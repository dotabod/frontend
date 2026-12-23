import { NodeClient, defaultStackParser, getCurrentScope, getIsolationScope } from '@sentry/nextjs'
import { act, renderHook, screen } from '@testing-library/react'
import { App, ConfigProvider } from 'antd'
import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime'
import type { PropsWithChildren } from 'react'
import { SWRConfig } from 'swr'
import type { State } from 'swr'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createMockRouter } from '@/__tests__/utils/mock-factories'
import { SubscriptionProviderMain } from '@/hooks/subscription-provider'
import { SubscriptionContext } from '@/hooks/use-subscription'
import type { SubscriptionContextType } from '@/hooks/use-subscription'
import { Settings } from '@/lib/default-settings'
import type { defaultSettings } from '@/lib/default-settings'
import { useSettingEnabled } from '@/lib/hooks/use-setting-enabled'
import { useUpdate, useUpdateAccount, useUpdateSetting } from '@/lib/hooks/use-update-setting'
import type { SettingsSteamAccount } from '@/lib/hooks/use-update-setting'

const path = '/api/settings'
const accountPath = '/api/settings/accounts'
const pro = { status: 'ACTIVE', tier: 'PRO' }

type Snapshot =
  | { value: boolean }
  | (ReturnType<typeof useUpdateSetting>['original'] & { subscription?: typeof pro })

const setup = (initial: Snapshot, accounts?: SettingsSteamAccount[]) => {
  const router = createMockRouter()
  const cache = new Map<string, State<unknown, Error>>()
  cache.set(path, { data: initial })
  if (accounts) {
    cache.set(accountPath, { data: { accounts } })
  }

  const save = Promise.withResolvers<Response>()
  const request = vi.fn<typeof fetch>().mockReturnValue(save.promise)
  vi.stubGlobal('fetch', request)

  const subscriptionRenders = vi
    .fn<(value: SubscriptionContextType | null) => null>()
    .mockReturnValue(null)
  const wrapper = ({ children }: PropsWithChildren) => (
    <RouterContext.Provider value={router}>
      <SWRConfig value={{ provider: () => cache }}>
        <ConfigProvider theme={{ token: { motion: false } }}>
          <App>
            <SubscriptionProviderMain>
              <SubscriptionContext.Consumer>{subscriptionRenders}</SubscriptionContext.Consumer>
              {children}
            </SubscriptionProviderMain>
          </App>
        </ConfigProvider>
      </SWRConfig>
    </RouterContext.Provider>
  )
  const finish = async (status = 200) => {
    await act(async () => {
      save.resolve(new Response(null, { status }))
      await save.promise
    })
  }

  return { cache, finish, request, save, subscriptionRenders, wrapper }
}

const observeFailures = () => {
  const scope = getCurrentScope()
  // Sentry records breadcrumbs only with a client. Keep transport disabled and restore the scope.
  const client = new NodeClient({
    enabled: false,
    integrations: [],
    stackParser: defaultStackParser,
    transport: () => {
      throw new Error('No Sentry transport in unit tests')
    },
  })
  vi.spyOn(scope, 'getClient').mockReturnValue(client)
  const capture = vi.spyOn(scope, 'captureException').mockReturnValue('failed-mutation')
  const isolation = getIsolationScope()
  const breadcrumb = vi.spyOn(isolation, 'addBreadcrumb').mockReturnValue(isolation)
  return { breadcrumb, capture }
}

describe('settings updates', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('patches the custom endpoint and commits the same optimistic snapshot to the settings cache', async () => {
    const initial = { settings: [{ key: 'showRankImage', value: true }] }
    const { cache, finish, request, wrapper } = setup(initial)
    const transform = vi.fn<
      (data: typeof initial | undefined, change: { value: boolean }) => typeof initial
    >((data, change) => ({
      ...data,
      settings: [{ key: 'showRankImage', value: change.value }],
    }))
    const { result } = renderHook(
      () => useUpdate<typeof initial, { value: boolean }>({ dataTransform: transform, path }),
      { wrapper },
    )
    act(() => {
      result.current.updateSetting({ value: false }, '/api/settings/showRankImage')
    })
    const optimistic = cache.get(path)?.data

    expect(request.mock.calls).toMatchObject([
      [
        '/api/settings/showRankImage',
        { body: JSON.stringify({ value: false }), keepalive: true, method: 'PATCH' },
      ],
    ])
    // Nothing may cancel a save, and leaving the page must not either.
    expect(request.mock.calls[0][1]?.signal).toBeUndefined()
    expect(optimistic).toStrictEqual({ settings: [{ key: 'showRankImage', value: false }] })
    await finish()
    expect(cache.get(path)?.data).toBe(optimistic)
    expect(transform).toHaveBeenCalledOnce()
  })

  it('keeps isSaving true while the mutation is in flight', async () => {
    const { finish, wrapper } = setup({ value: false })
    const { result } = renderHook(
      () => useUpdate<{ value: boolean }, { value: boolean }>({ path }),
      { wrapper },
    )
    expect(result.current.isSaving).toBeFalsy()
    act(() => {
      result.current.updateSetting({ value: true }, '/api/settings/bets')
    })
    expect(result.current.isSaving).toBeTruthy()
    await finish()
    expect(result.current.isSaving).toBeFalsy()
  })

  it.each([
    { error: new TypeError('Failed to fetch'), report: false },
    { error: new TypeError('Load failed'), report: false },
    { error: new TypeError('NetworkError when attempting to fetch resource.'), report: false },
    { error: new TypeError('Cannot convert circular structure to JSON'), report: true },
  ])(
    'rolls back a rejected mutation and preserves actionable errors ($error.message)',
    async ({ error, report }) => {
      const { breadcrumb, capture } = observeFailures()
      const initial = { value: false }
      const { save, wrapper } = setup(initial)
      const { result } = renderHook(() => useUpdate<typeof initial, typeof initial>({ path }), {
        wrapper,
      })

      act(() => {
        result.current.updateSetting({ value: true })
      })
      expect(result.current.data).toStrictEqual({ value: true })
      await act(async () => {
        save.reject(error)
        await expect(save.promise).rejects.toBe(error)
      })

      expect(result.current.data).toBe(initial)
      expect(
        screen.getByText("Couldn't reach the server. Check your connection."),
      ).toBeInTheDocument()
      expect(capture).toHaveBeenCalledTimes(report ? 1 : 0)
      expect(breadcrumb).toHaveBeenCalledTimes(report ? 0 : 1)
    },
  )

  it('reports a failed PATCH to Sentry and shows a status-aware toast', async () => {
    const { capture } = observeFailures()
    const { finish, wrapper } = setup({ value: false })
    const { result } = renderHook(
      () => useUpdate<{ value: boolean }, { value: boolean }>({ path }),
      { wrapper },
    )
    act(() => {
      result.current.updateSetting({ value: true }, '/api/settings/bets')
    })
    await finish(403)
    expect(capture.mock.calls).toMatchObject([
      [
        new Error('Settings PATCH 403'),
        {
          captureContext: {
            extra: { path: '/api/settings/bets', status: 403 },
            tags: { feature: 'settings-mutation' },
          },
        },
      ],
    ])
    expect(
      screen.getByText("You don't have permission to change this setting."),
    ).toBeInTheDocument()
    expect(result.current.data).toStrictEqual({ value: false })
  })

  it('retains read-only accounts during an optimistic update', async () => {
    const ownedAccount = {
      canEdit: true,
      connectedUserIds: [],
      leaderboard_rank: null,
      mmr: 5000,
      name: 'Owned account',
      steam32Id: 111,
    }
    const linkedAccount = {
      canEdit: false,
      connectedUserIds: ['owner-name'],
      leaderboard_rank: null,
      mmr: 4000,
      name: 'Linked account',
      steam32Id: 222,
    }
    const { finish, wrapper } = setup({}, [ownedAccount, linkedAccount])
    const { result } = renderHook(useUpdateAccount, { wrapper })
    const updated = { ...ownedAccount, mmr: 6000 }
    act(() => {
      result.current.update([updated])
    })
    expect(result.current.data?.accounts).toStrictEqual([updated, linkedAccount])
    await finish()
    expect(result.current.data?.accounts?.[1]).toBe(linkedAccount)
  })

  it('flips a stored chatter through its parent endpoint while retaining sibling chatters', async () => {
    const { finish, request, wrapper } = setup({
      settings: [{ key: 'chatters', value: { smoke: { enabled: true }, tip: { enabled: false } } }],
    })
    const { result } = renderHook(() => useUpdateSetting('chatters.tip'), { wrapper })
    expect(result.current.data).toBeFalsy()
    act(() => {
      result.current.updateSetting(true)
    })
    expect(result.current.data).toBeTruthy()
    expect(request.mock.calls).toMatchObject([
      [
        '/api/settings/chatters',
        { body: JSON.stringify({ value: { tip: { enabled: true } } }), method: 'PATCH' },
      ],
    ])
    expect(result.current.original.settings).toStrictEqual([
      { key: 'chatters', value: { smoke: { enabled: true }, tip: { enabled: true } } },
    ])
    await finish()
    expect(result.current.data).toBeTruthy()
  })

  it('creates a missing chatter parent when disabling a default-on chatter', async () => {
    const { finish, request, wrapper } = setup({ settings: [] })
    const { result } = renderHook(() => useUpdateSetting('chatters.tip'), { wrapper })
    expect(result.current.data).toBeTruthy()
    act(() => {
      result.current.updateSetting(false)
    })
    expect(result.current.data).toBeFalsy()
    const value = { tip: { enabled: false } }
    expect(request.mock.calls).toMatchObject([
      ['/api/settings/chatters', { body: JSON.stringify({ value }), method: 'PATCH' }],
    ])
    await finish()
    expect(result.current.original.settings).toStrictEqual([{ key: 'chatters', value }])
  })

  it('sends the complete PRO rank filter and commits it without a second settings snapshot', async () => {
    const { cache, finish, request, wrapper } = setup({ settings: [], subscription: pro })
    const { result } = renderHook(
      () => useUpdateSetting<typeof defaultSettings.rankOnly>(Settings.rankOnly),
      { wrapper },
    )
    const value = { enabled: true, minimumRank: 'Archon', minimumRankTier: 41 }
    expect(result.current.tierAccess).toStrictEqual({ hasAccess: true, requiredTier: 'PRO' })
    act(() => {
      result.current.updateSetting(value)
    })
    const optimistic = result.current.original
    expect(request.mock.calls).toMatchObject([
      ['/api/settings/rankOnly', { body: JSON.stringify({ value }), method: 'PATCH' }],
    ])
    expect(result.current.data).toStrictEqual(value)
    await finish()
    expect(cache.get(path)?.data).toBe(optimistic)
    expect(result.current.original.settings).toStrictEqual([{ key: 'rankOnly', value }])
  })

  it('updates settings readers without rendering subscription-only consumers', async () => {
    const { finish, subscriptionRenders, wrapper } = setup({
      settings: [{ key: 'bets', value: true }],
      subscription: pro,
    })
    const { result } = renderHook(
      () => ({
        bets: useSettingEnabled(Settings.bets),
        write: useUpdateSetting(Settings.bets).updateSetting,
      }),
      { wrapper },
    )
    expect(result.current.bets).toBeTruthy()
    const initialCount = subscriptionRenders.mock.calls.length
    expect(initialCount).toBeGreaterThan(0)
    act(() => {
      result.current.write(false)
    })
    expect(result.current.bets).toBeFalsy()
    await finish()
    expect(subscriptionRenders).toHaveBeenCalledTimes(initialCount)
  })
})
