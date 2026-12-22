import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import Cookies from 'js-cookie'
import { afterEach, describe, expect, it, vi } from 'vitest'

import CookieConsent from '@/components/cookie-consent'
import { PrivacyChoices } from '@/components/privacy-choices'
import {
  analyticsEnabled,
  googleConsent,
  showCookieConsentSettings,
  useCookiePreferences,
} from '@/lib/cookie-manager'
import type { CookiePreferences } from '@/lib/cookie-manager'

const key = 'cookieConsent'
const preferences = { analytics: true, marketing: false, necessary: true, preferences: false }
const refused = { analytics: false, marketing: false, necessary: true, preferences: false }
const accepted = { analytics: true, marketing: true, necessary: true, preferences: true }
const store = (value: CookiePreferences & { version?: number }) => {
  Cookies.set(key, JSON.stringify(value))
}
const banner = () => screen.queryByRole('region', { name: 'Cookie consent' })

const blockStorage = (): never => {
  throw new DOMException('Storage disabled', 'SecurityError')
}

const sendOptOutSignal = () => {
  Object.defineProperty(navigator, 'globalPrivacyControl', { configurable: true, value: true })
}

describe(CookieConsent, () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    Reflect.deleteProperty(navigator, 'globalPrivacyControl')
    for (const name of [key, '_ga', 'hubspotutk', 'messagesUtk']) {
      Cookies.remove(name)
    }
    localStorage.removeItem('cookieConsent:v1')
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
    expect(JSON.parse(Cookies.get(key) ?? '')).toMatchObject({ ...preferences, version: 2 })
    expect(Cookies.get(key)).toMatch(/"decidedAt":"\d{4}-/u)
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

  it('asks again after an opt-in to the older categories, but respects an older refusal', () => {
    store(accepted)
    const optIn = render(<CookieConsent />)
    expect(banner()).toBeInTheDocument()
    expect(analyticsEnabled()).toBeFalsy()
    optIn.unmount()

    store(refused)
    render(<CookieConsent />)
    expect(banner()).toBeNull()
    expect(analyticsEnabled()).toBeFalsy()
  })

  it('updates existing subscribers when a second tab revokes consent', () => {
    store({ ...preferences, version: 2 })
    vi.stubEnv('NEXT_PUBLIC_GA_MEASUREMENT_ID', 'G-TEST')
    const { result } = renderHook(useCookiePreferences)
    expect(analyticsEnabled()).toBeTruthy()
    Cookies.remove(key)
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'cookieConsent:v1' }))
    })
    expect(result.current.hasConsented).toBeFalsy()
    expect(analyticsEnabled()).toBeFalsy()
    expect(window['ga-disable-G-TEST']).toBeTruthy()
  })

  it('removes tracking cookies left from before the visitor made a choice', () => {
    Cookies.set('hubspotutk', 'old')
    Cookies.set('_ga', 'old')
    Cookies.set('messagesUtk', 'chat')
    render(<CookieConsent />)
    expect(Cookies.get('hubspotutk')).toBeUndefined()
    expect(Cookies.get('_ga')).toBeUndefined()
    // Someone may have opened the chat without accepting anything else.
    expect(Cookies.get('messagesUtk')).toBe('chat')
  })

  it('discards unsaved changes, then applies the saved selection and removes analytics cookies', async () => {
    store({ ...preferences, version: 2 })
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
    fireEvent.click(screen.getByRole('button', { name: 'Save choices' }))
    expect(analyticsEnabled()).toBeFalsy()
    expect(Cookies.get('_ga')).toBeUndefined()
  })

  it('hides the banner and deletes chat cookies when the visitor rejects everything', () => {
    Cookies.set('messagesUtk', 'chat')
    render(<CookieConsent />)
    fireEvent.click(screen.getByRole('button', { name: 'Reject all' }))
    expect(banner()).toBeNull()
    expect(analyticsEnabled()).toBeFalsy()
    expect(Cookies.get('messagesUtk')).toBeUndefined()
  })

  it('lets a Global Privacy Control signal override an earlier opt-in and shows that it did', async () => {
    store({ ...accepted, version: 2 })
    sendOptOutSignal()
    render(
      <>
        <CookieConsent />
        <PrivacyChoices />
      </>,
    )
    expect(analyticsEnabled()).toBeFalsy()
    expect(screen.getByText('Opt-Out Request Honored')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Your Privacy Choices' }))
    const marketing = await screen.findByRole('checkbox', { name: 'Marketing' })
    expect(marketing).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Accept all' }))
    expect(JSON.parse(Cookies.get(key) ?? '')).toMatchObject({
      analytics: false,
      marketing: false,
      preferences: true,
    })
  })

  it('does not ask a visitor whose browser already opted out', () => {
    sendOptOutSignal()
    render(<CookieConsent />)
    expect(banner()).toBeNull()
  })

  it('denies every Google ad signal without marketing consent', () => {
    expect(googleConsent(preferences)).toMatchObject({
      ad_personalization: 'denied',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      analytics_storage: 'granted',
    })
  })
})
