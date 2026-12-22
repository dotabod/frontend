import Cookies from 'js-cookie'
import { useSyncExternalStore } from 'react'
import { z } from 'zod'

import { forgetChatRequest } from './support-chat'

declare global {
  interface Navigator {
    // https://www.w3.org/TR/gpc/. Browsers without support leave it undefined.
    readonly globalPrivacyControl?: boolean
  }
  interface Window {
    gtag?: (command: string, ...args: unknown[]) => void
    [gaOptOut: `ga-disable-${string}`]: boolean | undefined
  }
}

// Raise this when an optional category gains a new purpose. Anyone who opted in
// under an older version is asked again. An earlier refusal still stands.
const CONSENT_VERSION = 2
const CONSENT_DAYS = 180

const storedConsent = z.object({
  analytics: z.boolean(),
  marketing: z.boolean(),
  necessary: z.literal(true),
  preferences: z.boolean(),
  version: z.number().optional(),
})

export interface CookiePreferences {
  necessary: boolean
  analytics: boolean
  marketing: boolean
  preferences: boolean
}

const COOKIE_PREFERENCES_KEY = 'cookieConsent'
const STORAGE_KEY = 'cookieConsent:v1'
const CONSENT_EVENT = 'consentUpdate'
export const SHOW_SETTINGS_EVENT = 'cookie-consent-show-settings'

const defaults: CookiePreferences = {
  analytics: false,
  marketing: false,
  necessary: true,
  preferences: false,
}

const optionalCookies = {
  analytics: /^_ga(?:_|$)/u,
  marketing: /^(?:hubspotutk|__hstc|__hssc|__hssrc)$/u,
  preferences: /^(?:messagesUtk$|hs-messages-)/u,
}
type OptionalCategory = keyof typeof optionalCookies

interface ConsentSnapshot {
  hasConsented: boolean
  loaded: boolean
  // The browser sends Global Privacy Control, a legally binding opt-out in several US states.
  optedOut: boolean
  preferences: CookiePreferences
}

const serverSnapshot: ConsentSnapshot = {
  hasConsented: false,
  loaded: false,
  optedOut: false,
  preferences: defaults,
}

const hasOptOutSignal = () => navigator.globalPrivacyControl === true

const applyOptOut = (preferences: CookiePreferences): CookiePreferences =>
  hasOptOutSignal() ? { ...preferences, analytics: false, marketing: false } : preferences

const readStoredConsent = (): CookiePreferences | null => {
  try {
    const value = Cookies.get(COOKIE_PREFERENCES_KEY)
    if (value === undefined) {
      return null
    }
    const parsed = storedConsent.safeParse(JSON.parse(value))
    if (!parsed.success) {
      return null
    }
    const { version, ...preferences } = parsed.data
    const optedIn = preferences.analytics || preferences.marketing || preferences.preferences
    return optedIn && version !== CONSENT_VERSION ? null : preferences
  } catch {
    // Malformed cookies and blocked storage both default to essential cookies only.
    return null
  }
}

// A page can have dozens of tracking hooks. Read cookies once per document
// and share the result until the banner or another tab changes consent.
const readConsent = (): ConsentSnapshot => {
  const stored = readStoredConsent()
  return {
    hasConsented: stored !== null,
    loaded: true,
    optedOut: hasOptOutSignal(),
    preferences: applyOptOut(stored ?? defaults),
  }
}

let snapshot: ConsentSnapshot | null = null
const listeners = new Set<() => void>()
const getSnapshot = () => {
  snapshot ??= readConsent()
  return snapshot
}
const getServerSnapshot = () => serverSnapshot

const consentState = (granted: boolean) => (granted ? 'granted' : 'denied')

export const googleConsent = ({ analytics, marketing, preferences }: CookiePreferences) => ({
  ad_personalization: consentState(marketing),
  ad_storage: consentState(marketing),
  ad_user_data: consentState(marketing),
  analytics_storage: consentState(analytics),
  functionality_storage: 'granted',
  personalization_storage: consentState(preferences),
})

const refreshConsent = () => {
  snapshot = readConsent()
  const { preferences } = snapshot
  window.gtag?.('consent', 'update', googleConsent(preferences))
  // Denied consent alone still lets a loaded Google tag send cookieless pings.
  const gaId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? ''
  if (gaId !== '') {
    window[`ga-disable-${gaId}`] = !preferences.analytics
  }
  for (const notify of listeners) {
    notify()
  }
}

const refreshFromStorage = (event: StorageEvent) => {
  if (event.key === STORAGE_KEY || event.key === COOKIE_PREFERENCES_KEY || event.key === null) {
    window.dispatchEvent(new Event(CONSENT_EVENT))
  }
}

const clearCookies = (categories: OptionalCategory[]) => {
  const { hostname } = window.location
  const domains = new Set(['', hostname, hostname.split('.').slice(-2).join('.')])
  for (const name of Object.keys(Cookies.get())) {
    if (categories.some((category) => optionalCookies[category].test(name))) {
      for (const domain of domains) {
        Cookies.remove(name, { domain, path: '/' })
      }
    }
  }
}

const deniedCategories = (preferences: CookiePreferences, categories: OptionalCategory[]) =>
  categories.filter((category) => !preferences[category])

export const subscribeToConsent = (notify: () => void) => {
  if (listeners.size === 0) {
    window.addEventListener(CONSENT_EVENT, refreshConsent)
    window.addEventListener('storage', refreshFromStorage)
    try {
      // Tracking cookies can predate this visitor's choice. Chat cookies stay, because
      // opening the chat is itself a request for them.
      clearCookies(deniedCategories(getSnapshot().preferences, ['analytics', 'marketing']))
    } catch {
      // There is nothing to clear when the browser blocks cookies.
    }
  }
  listeners.add(notify)
  return () => {
    listeners.delete(notify)
    if (listeners.size === 0) {
      window.removeEventListener(CONSENT_EVENT, refreshConsent)
      window.removeEventListener('storage', refreshFromStorage)
      snapshot = null
    }
  }
}

const updatePreferences = (choice: CookiePreferences) => {
  const preferences = applyOptOut({ ...choice, necessary: true })
  try {
    Cookies.set(
      COOKIE_PREFERENCES_KEY,
      JSON.stringify({
        ...preferences,
        decidedAt: new Date().toISOString(),
        version: CONSENT_VERSION,
      }),
      {
        expires: CONSENT_DAYS,
        path: '/',
        sameSite: 'Lax',
        secure: window.location.protocol === 'https:',
      },
    )
    clearCookies(deniedCategories(preferences, ['analytics', 'marketing', 'preferences']))
  } catch {
    // Safari and embedded browsers can deny writes. Never enable analytics
    // unless the opt-in can also be read back from this document.
  }
  try {
    // Cookies don't notify other tabs. A storage write does.
    localStorage.setItem(STORAGE_KEY, String(Date.now()))
  } catch {
    // Blocked local storage must not prevent the current page applying consent.
  }
  if (!preferences.preferences) {
    forgetChatRequest()
  }
  window.dispatchEvent(new Event(CONSENT_EVENT))
}

export const useCookiePreferences = () => {
  const state = useSyncExternalStore(subscribeToConsent, getSnapshot, getServerSnapshot)
  return { ...state, updatePreferences }
}

export const analyticsEnabled = () => getSnapshot().preferences.analytics

export const showCookieConsentSettings = () => {
  window.dispatchEvent(new Event(SHOW_SETTINGS_EVENT))
}
