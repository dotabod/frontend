import Cookies from 'js-cookie'
import { afterEach, describe, expect, it, vi } from 'vitest'

const visit = (path: string) => {
  window.history.replaceState(null, '', path)
  window.dispatchEvent(new Event('popstate'))
}

const allowAnalytics = (analytics: boolean) => {
  const choice = { analytics, marketing: false, necessary: true, preferences: false, version: 2 }
  Cookies.set('cookieConsent', JSON.stringify(choice), { path: '/' })
  window.dispatchEvent(new Event('consentUpdate'))
}

describe('session replay on page load', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    Cookies.remove('cookieConsent', { path: '/' })
    window.history.replaceState(null, '', '/')
  })

  it('loads only with analytics consent, and never on an overlay', async () => {
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', 'http://public@127.0.0.1:9321/1')
    vi.stubGlobal('fetch', async () => await Promise.resolve(new Response()))
    const { getClient } = await import('@sentry/nextjs')
    const replay = () => getClient()?.getIntegrationByName('Replay')

    await import('@/instrumentation-client')
    await vi.dynamicImportSettled()
    expect(getClient()).toBeDefined()
    expect(replay()).toBeUndefined()

    visit('/overlay/user-id')
    allowAnalytics(true)
    await vi.dynamicImportSettled()
    expect(replay()).toBeUndefined()

    visit('/dashboard')
    await vi.waitFor(() => {
      expect(replay()).toBeDefined()
    })
    allowAnalytics(false)
  })
})
