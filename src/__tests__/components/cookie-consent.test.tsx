import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import Cookies from 'js-cookie'
import { afterEach, describe, expect, it, vi } from 'vitest'

import CookieConsent from '@/components/cookie-consent'
import {
  analyticsEnabled,
  showCookieConsentSettings,
  useCookiePreferences,
} from '@/lib/cookie-manager'

const key = 'cookieConsent'
const preferences = { analytics: true, marketing: false, necessary: true, preferences: false }

const blockStorage = (): never => {
  throw new DOMException('Storage disabled', 'SecurityError')
}

describe(CookieConsent, () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    Cookies.remove(key)
    Cookies.remove('_ga')
    localStorage.removeItem('cookieConsent:v1')
    localStorage.removeItem('cookie_preferences_updated')
  })

  it('persists a verified opt-in even when local storage is unavailable', () => {
    vi.stubGlobal('localStorage', { getItem: blockStorage, setItem: blockStorage })
    const first = renderHook(useCookiePreferences)
    const second = renderHook(useCookiePreferences)
    act(() => {
      first.result.current.updatePreferences(preferences)
    })
    expect(second.result.current.preferences).toStrictEqual(preferences)
    expect(second.result.current.hasConsented).toBeTruthy()
    expect(analyticsEnabled()).toBeTruthy()
    expect(Cookies.get(key)).toBe(JSON.stringify(preferences))
  })

  it.each(['malformed', '{"analytics":true}', '{"analytics":"false","necessary":true}'])(
    'keeps tracking disabled for malformed input %s',
    (value) => {
      Cookies.set(key, value)
      const { result } = renderHook(useCookiePreferences)
      expect(result.current.hasConsented).toBeFalsy()
      expect(analyticsEnabled()).toBeFalsy()
    },
  )

  it('updates existing subscribers when a second tab revokes consent', () => {
    Cookies.set(key, JSON.stringify(preferences))
    const { result } = renderHook(useCookiePreferences)
    expect(analyticsEnabled()).toBeTruthy()
    Cookies.remove(key)
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'cookieConsent:v1' }))
    })
    expect(result.current.hasConsented).toBeFalsy()
    expect(analyticsEnabled()).toBeFalsy()
    expect(window._ga_enabled).toBeFalsy()
  })

  it('discards unsaved changes, then applies the saved selection and removes analytics cookies', async () => {
    Cookies.set(key, JSON.stringify(preferences))
    Cookies.set('_ga', 'discard')
    render(<CookieConsent />)
    act(showCookieConsentSettings)
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Analytics' }))
    expect(analyticsEnabled()).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    act(showCookieConsentSettings)
    const draft = await screen.findByRole('checkbox', { name: 'Analytics' })
    expect(draft).toBeChecked()
    fireEvent.click(draft)
    fireEvent.click(screen.getByRole('button', { name: 'Save Preferences' }))
    expect(analyticsEnabled()).toBeFalsy()
    expect(Cookies.get('_ga')).toBeUndefined()
  })

  it('hides the banner when the visitor rejects optional cookies', () => {
    render(<CookieConsent />)
    fireEvent.click(screen.getByRole('button', { name: 'Reject non-essential' }))
    expect(screen.queryByRole('region', { name: 'Cookie consent' })).toBeNull()
    expect(analyticsEnabled()).toBeFalsy()
  })
})
