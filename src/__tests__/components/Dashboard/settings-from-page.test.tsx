import { act, renderHook, waitFor } from '@testing-library/react'
import { App } from 'antd'
import type { PropsWithChildren } from 'react'
import { mutate, preload, unload } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Navigation } from '@/__tests__/utils/navigation'
import { SettingsFromPage } from '@/components/Dashboard/settings-from-page'
import { SubscriptionProviderMain } from '@/hooks/subscription-provider'
import { Settings } from '@/lib/default-settings'
import { useUpdateSetting } from '@/lib/hooks/use-update-setting'

const settingsWith = (streamDelay: number) => ({
  settings: [{ key: 'streamDelay', value: streamDelay }],
  stream_online: true,
  subscription: { status: 'ACTIVE', tier: 'PRO' },
})

const stubApi = (patchStatus = 200) => {
  const reads: string[] = []
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') {
      return await Promise.resolve(new Response(null, { status: patchStatus }))
    }
    reads.push(input)
    return await Promise.resolve(Response.json(settingsWith(9)))
  })
  return reads
}

/** What the server sends: the settings as JSON, in a promise. */
const sent = async (streamDelay: number) =>
  await Promise.resolve(JSON.stringify(settingsWith(streamDelay)))

/** A dashboard page, as the layout wraps it. It uses SWR's own cache, like the app. */
const showDashboard = (settings?: PromiseLike<string | null>, reactStrictMode = false) => {
  const wrapper = ({ children }: PropsWithChildren) => (
    <Navigation>
      <SettingsFromPage settings={settings} />
      <App>
        <SubscriptionProviderMain>{children}</SubscriptionProviderMain>
      </App>
    </Navigation>
  )
  return renderHook(() => useUpdateSetting<number>(Settings.streamDelay), {
    reactStrictMode,
    wrapper,
  })
}

const loaded = async (page: ReturnType<typeof showDashboard>) => {
  await waitFor(() => {
    expect(page.result.current.loading).toBeFalsy()
  })
  return page.result.current.data
}

describe('settings sent with the page', () => {
  beforeEach(() => {
    unload()
    window.history.replaceState(null, '', '/dashboard')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('takes the place of the first request', async () => {
    const reads = stubApi()
    const page = showDashboard(sent(3))

    await expect(loaded(page)).resolves.toBe(3)
    expect(page.result.current.tierAccess.hasAccess).toBeTruthy()
    expect(reads).toStrictEqual([])
  })

  // Strict Mode runs effects twice. A second copy would answer a later request with old settings.
  it('leaves no copy waiting after effects run twice', async () => {
    stubApi()
    const page = showDashboard(sent(3), true)
    await loaded(page)

    const waiting = preload('/api/settings', async () => await Promise.resolve('nothing'))

    await expect(Promise.resolve(waiting)).resolves.toBe('nothing')
  })

  it.each([
    ['the server could not read them', async () => await Promise.resolve(null)],
    ['the page was cut off', async () => await Promise.reject(new Error('Connection closed'))],
  ])('asks the API when %s', async (_why, settings) => {
    const reads = stubApi()
    const page = showDashboard(settings())

    await expect(loaded(page)).resolves.toBe(9)
    expect(reads).toStrictEqual(['/api/settings'])
  })

  it.each([
    ['checkout returns to the dashboard', '/dashboard?paid=true&trial=false'],
    ['PayPal returns to the dashboard', '/dashboard?paid=true&paypal=true'],
    ['the billing portal or a crypto payment returns', '/dashboard/billing'],
  ])('asks the API when %s', async (_why, url) => {
    window.history.replaceState(null, '', url)
    const reads = stubApi()
    const page = showDashboard(sent(3))

    await expect(loaded(page)).resolves.toBe(9)
    expect(reads).toStrictEqual(['/api/settings'])
  })

  it('asks the API for every read after the first', async () => {
    const reads = stubApi()
    const page = showDashboard(sent(3))
    await loaded(page)

    // Billing does this after a payment or gift credit goes through.
    await act(async () => {
      await mutate('/api/settings')
    })

    expect(page.result.current.data).toBe(9)
    expect(reads).toStrictEqual(['/api/settings'])
  })

  it('keeps what the browser has when the dashboard is shown again', async () => {
    const reads = stubApi()
    const first = showDashboard(sent(3))
    await loaded(first)
    act(() => {
      first.result.current.updateSetting(5)
    })
    await waitFor(() => {
      expect(first.result.current.isSaving).toBeFalsy()
    })
    first.unmount()

    const second = showDashboard(sent(3))

    await expect(loaded(second)).resolves.toBe(5)
    expect(reads).toStrictEqual([])
    // A copy left waiting would answer the next poll with what it held before the change.
    const waiting = preload('/api/settings', async () => await Promise.resolve('nothing'))
    await expect(Promise.resolve(waiting)).resolves.toBe('nothing')
  })

  it.each([
    ['keeps a saved change', 200, 5],
    ['rolls back a refused change', 500, 3],
  ])('%s made on top of them', async (_name, status, expected) => {
    const reads = stubApi(status)
    const page = showDashboard(sent(3))
    await loaded(page)

    act(() => {
      page.result.current.updateSetting(5)
    })

    await waitFor(() => {
      expect(page.result.current.isSaving).toBeFalsy()
    })
    expect(page.result.current.data).toBe(expected)
    expect(page.result.current.confirmed).toBe(expected)
    expect(reads).toStrictEqual([])
  })
})
