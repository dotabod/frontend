import * as Sentry from '@sentry/nextjs'
import { act, render, renderHook, waitFor } from '@testing-library/react'
import useSWR from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useUpdate, useUpdateAccount, useUpdateSetting } from '@/lib/hooks/use-update-setting'

const mutateMock = vi.hoisted(() => vi.fn())
const messageOpenMock = vi.hoisted(() => vi.fn())

vi.mock('next/router', () => ({
  useRouter: () => ({ isReady: true, pathname: '/dashboard', query: {} }),
}))

vi.mock('antd', () => ({
  App: {
    useApp: () => ({
      message: {
        open: messageOpenMock,
      },
    }),
  },
}))

vi.mock('swr', () => ({
  default: vi.fn(),
  useSWRConfig: () => ({
    mutate: mutateMock,
  }),
}))

// oxlint-disable-next-line anti-slop/no-module-mocking -- Extend the existing Sentry test seam to distinguish recoverable network failures from reportable exceptions.
vi.mock(import('@sentry/nextjs'), () => ({
  addBreadcrumb: vi.fn<typeof Sentry.addBreadcrumb>(),
  captureException: vi.fn<typeof Sentry.captureException>(),
}))

// useUpdateSetting gates writes on tier access via useSubscription; stub it. tip is
// a FREE chatter, so access is granted regardless of the value returned here.
vi.mock('@/hooks/use-subscription', () => ({
  useSubscription: () => ({ subscription: null }),
}))

describe(useUpdate, () => {
  beforeEach(() => {
    mutateMock.mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    mutateMock.mockReset()
    messageOpenMock.mockReset()
    vi.mocked(Sentry.captureException).mockReset()
    vi.mocked(Sentry.addBreadcrumb).mockReset()
  })

  it('patches custom setting endpoints while mutating the main settings cache', () => {
    const updateRef: {
      current?: ReturnType<
        typeof useUpdate<Record<string, unknown>, { value: boolean }>
      >['updateSetting']
    } = {}

    vi.mocked(useSWR).mockReturnValue({
      data: { settings: [{ key: 'showRankImage', value: true }] },
      error: undefined,
    } as ReturnType<typeof useSWR>)

    global.fetch = vi.fn().mockResolvedValue({ ok: true })

    const TestComponent = () => {
      const { updateSetting } = useUpdate<Record<string, unknown>, { value: boolean }>({
        dataTransform: (data, newValue) => ({
          ...data,
          settings: [{ key: 'showRankImage', value: newValue.value }],
        }),
        path: '/api/settings',
      })
      updateRef.current = updateSetting
      return null
    }

    render(<TestComponent />)

    act(() => {
      updateRef.current?.({ value: false }, '/api/settings/showRankImage')
    })

    expect(global.fetch).toHaveBeenCalledWith(
      '/api/settings/showRankImage',
      expect.objectContaining({
        body: JSON.stringify({ value: false }),
        method: 'PATCH',
        signal: expect.any(AbortSignal),
      }),
    )
    expect(mutateMock).toHaveBeenCalledWith(
      '/api/settings',
      expect.any(Promise),
      expect.objectContaining({
        optimisticData: {
          settings: [{ key: 'showRankImage', value: false }],
        },
      }),
    )
  })

  it('toggles isSaving while a mutation is in flight', async () => {
    const refs: {
      updateSetting?: ReturnType<
        typeof useUpdate<Record<string, unknown>, { value: boolean }>
      >['updateSetting']
      isSaving?: boolean
    } = {}
    const savingHistory: boolean[] = []

    vi.mocked(useSWR).mockReturnValue({
      data: { settings: [] },
      error: undefined,
    } as ReturnType<typeof useSWR>)

    let resolveFetch: ((value: Response) => void) | undefined
    global.fetch = vi.fn(
      async () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve
        }),
    )

    // SWR's mutate awaits the updateFn promise; we mimic that so the finally block runs.
    mutateMock.mockImplementation(async (_path, promise) => {
      await promise
    })

    const TestComponent = () => {
      const result = useUpdate<Record<string, unknown>, { value: boolean }>({
        dataTransform: (data, newValue) => ({ ...data, value: newValue.value }),
        path: '/api/settings',
      })
      refs.updateSetting = result.updateSetting
      refs.isSaving = result.isSaving
      savingHistory.push(result.isSaving)
      return null
    }

    render(<TestComponent />)

    expect(refs.isSaving).toBeFalsy()

    act(() => {
      refs.updateSetting?.({ value: true }, '/api/settings/bets')
    })

    await waitFor(() => {
      expect(refs.isSaving).toBeTruthy()
    })

    await act(async () => {
      resolveFetch?.({ ok: true } as Response)
    })

    await waitFor(() => {
      expect(refs.isSaving).toBeFalsy()
    })

    expect(savingHistory).toContain(true)
  })

  it.each([
    { error: new TypeError('Failed to fetch'), report: false },
    { error: new TypeError('Load failed'), report: false },
    { error: new TypeError('NetworkError when attempting to fetch resource.'), report: false },
    { error: new TypeError('Cannot convert circular structure to JSON'), report: true },
  ])(
    'rolls back a rejected mutation and preserves actionable errors: $error.message',
    async ({ error, report }) => {
      vi.mocked(useSWR).mockReturnValue({
        data: { value: false },
        error: null,
        isLoading: false,
        isValidating: false,
        mutate: async () => {
          await Promise.resolve()
        },
      })
      vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(error))
      let pending: Promise<unknown> | null = null
      mutateMock.mockImplementation(async (_path: string, promise: Promise<unknown>) => {
        pending = promise
        return await promise
      })
      const { result } = renderHook(() =>
        useUpdate<{ value: boolean }, { value: boolean }>({ path: '/api/settings' }),
      )
      await act(async () => {
        result.current.updateSetting({ value: true })
        await expect(pending).rejects.toBe(error)
      })
      expect(global.fetch).toHaveBeenCalledOnce()
      expect(mutateMock).toHaveBeenCalledWith(
        '/api/settings',
        expect.any(Promise),
        expect.objectContaining({ rollbackOnError: true }),
      )
      expect(messageOpenMock).toHaveBeenCalledWith({
        content: "Couldn't reach the server. Check your connection.",
        type: 'error',
      })
      expect(Sentry.captureException).toHaveBeenCalledTimes(report ? 1 : 0)
      expect(Sentry.addBreadcrumb).toHaveBeenCalledTimes(report ? 0 : 1)
      vi.unstubAllGlobals()
    },
  )

  it('reports failed mutations to Sentry and shows a status-aware toast', async () => {
    const updateRef: {
      current?: ReturnType<
        typeof useUpdate<Record<string, unknown>, { value: boolean }>
      >['updateSetting']
    } = {}

    vi.mocked(useSWR).mockReturnValue({
      data: { settings: [] },
      error: undefined,
    } as ReturnType<typeof useSWR>)

    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 403 })

    let updatePromise: Promise<unknown> | undefined
    mutateMock.mockImplementation(async (_path, promise) => {
      updatePromise = promise
      await promise.catch(() => {})
    })

    const TestComponent = () => {
      const { updateSetting } = useUpdate<Record<string, unknown>, { value: boolean }>({
        dataTransform: (data, newValue) => ({ ...data, value: newValue.value }),
        path: '/api/settings',
      })
      updateRef.current = updateSetting
      return null
    }

    render(<TestComponent />)

    act(() => {
      updateRef.current?.({ value: true }, '/api/settings/bets')
    })

    await act(async () => {
      await updatePromise?.catch(() => {})
    })

    expect(Sentry.captureException).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        extra: expect.objectContaining({ status: 403, path: '/api/settings/bets' }),
        tags: expect.objectContaining({ feature: 'settings-mutation' }),
      }),
    )
    expect(messageOpenMock).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.stringContaining('permission'),
        type: 'error',
      }),
    )
  })
})

describe(useUpdateAccount, () => {
  beforeEach(() => {
    mutateMock.mockResolvedValue(undefined)
    global.fetch = vi.fn().mockResolvedValue({ ok: true })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    mutateMock.mockReset()
    messageOpenMock.mockReset()
  })

  it('retains read-only accounts during an optimistic update', () => {
    const refs: { update?: ReturnType<typeof useUpdateAccount>['update'] } = {}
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

    vi.mocked(useSWR).mockReturnValue({
      data: { accounts: [ownedAccount, linkedAccount] },
      error: undefined,
    } as ReturnType<typeof useSWR>)

    const TestComponent = () => {
      refs.update = useUpdateAccount().update
      return null
    }

    render(<TestComponent />)

    act(() => {
      refs.update?.([{ ...ownedAccount, mmr: 6000 }])
    })

    expect(mutateMock).toHaveBeenCalledWith(
      '/api/settings/accounts',
      expect.any(Promise),
      expect.objectContaining({
        optimisticData: {
          accounts: [{ ...ownedAccount, mmr: 6000 }, linkedAccount],
        },
      }),
    )
  })
})

describe('useUpdateSetting (chatters)', () => {
  beforeEach(() => {
    mutateMock.mockResolvedValue(undefined)
    global.fetch = vi.fn().mockResolvedValue({ ok: true })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    mutateMock.mockReset()
    messageOpenMock.mockReset()
  })

  it('optimistically flips the toggled chatter so the switch reflects the new state', () => {
    const refs: { updateSetting?: (value: boolean | null) => void; value?: unknown } = {}

    vi.mocked(useSWR).mockReturnValue({
      data: {
        settings: [
          {
            key: 'chatters',
            value: { smoke: { enabled: true }, tip: { enabled: false } },
          },
        ],
      },
      error: undefined,
    } as ReturnType<typeof useSWR>)

    const TestComponent = () => {
      const { data, updateSetting } = useUpdateSetting<boolean | null>('chatters.tip')
      refs.updateSetting = updateSetting
      refs.value = data
      return null
    }

    render(<TestComponent />)

    // Sanity: the switch starts in the stored (disabled) state.
    expect(refs.value).toBeFalsy()

    act(() => {
      refs.updateSetting?.(true)
    })

    // The PATCH targets the parent `chatters` key with the nested {enabled} shape.
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/settings/chatters',
      expect.objectContaining({
        body: JSON.stringify({ value: { tip: { enabled: true } } }),
        method: 'PATCH',
      }),
    )

    // Regression: with revalidate off, the optimistic cache update is the only thing the UI
    // reads, so it must flip tip to enabled (leaving other chatters intact) rather
    // than stashing the payload under a stray `value` key.
    expect(mutateMock).toHaveBeenCalledWith(
      '/api/settings',
      expect.any(Promise),
      expect.objectContaining({
        optimisticData: {
          settings: [
            {
              key: 'chatters',
              value: { smoke: { enabled: true }, tip: { enabled: true } },
            },
          ],
        },
      }),
    )
  })
})
