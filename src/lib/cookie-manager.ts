import Cookies from 'js-cookie'
import { useSyncExternalStore } from 'react'
import { z } from 'zod'

const consent = z.object({
  analytics: z.boolean(),
  marketing: z.boolean(),
  necessary: z.literal(true),
  preferences: z.boolean(),
})

export interface CookiePreferences {
  necessary: boolean
  analytics: boolean
  marketing: boolean
  preferences: boolean
}

const COOKIE_PREFERENCES_KEY = 'cookieConsent'
const STORAGE_KEY = 'cookieConsent:v1'
const UPDATED_KEY = 'cookie_preferences_updated'
const CONSENT_EVENT = 'consentUpdate'
export const COOKIE_EVENTS = {
  SHOW_BANNER: 'cookie-consent-show-banner',
  SHOW_SETTINGS: 'cookie-consent-show-settings',
}

const defaults: CookiePreferences = {
  analytics: false,
  marketing: false,
  necessary: true,
  preferences: false,
}

const serverSnapshot = { hasConsented: false, loaded: false, preferences: defaults }
const noConsent = { ...serverSnapshot, loaded: true }
type ConsentSnapshot = typeof serverSnapshot

// A page can have dozens of tracking hooks. Read cookies once per document
// and share the result until the banner or another tab changes consent.
const readConsent = (): ConsentSnapshot => {
  try {
    const value = Cookies.get(COOKIE_PREFERENCES_KEY)
    if (value === undefined) {
      return noConsent
    }
    const parsed = consent.safeParse(JSON.parse(value))
    return parsed.success
      ? { hasConsented: true, loaded: true, preferences: parsed.data }
      : noConsent
  } catch {
    // Malformed cookies and blocked storage both default to essential cookies only.
    return noConsent
  }
}

let snapshot: ConsentSnapshot | null = null
const listeners = new Set<() => void>()
const getSnapshot = () => {
  snapshot ??= readConsent()
  return snapshot
}
const getServerSnapshot = () => serverSnapshot

const refreshConsent = () => {
  snapshot = readConsent()
  const applied = snapshot.preferences
  window.gtag?.('consent', 'update', {
    ad_storage: applied.marketing ? 'granted' : 'denied',
    analytics_storage: applied.analytics ? 'granted' : 'denied',
    functionality_storage: 'granted',
    personalization_storage: applied.preferences ? 'granted' : 'denied',
  })
  window._ga_enabled = applied.analytics
  for (const notify of listeners) {
    notify()
  }
}

const refreshFromStorage = (event: StorageEvent) => {
  if (event.key === STORAGE_KEY || event.key === COOKIE_PREFERENCES_KEY || event.key === null) {
    window.dispatchEvent(new Event(CONSENT_EVENT))
  }
}

const subscribe = (notify: () => void) => {
  if (listeners.size === 0) {
    window.addEventListener(CONSENT_EVENT, refreshConsent)
    window.addEventListener('storage', refreshFromStorage)
    try {
      if (getSnapshot().hasConsented && localStorage.getItem(UPDATED_KEY) === null) {
        localStorage.setItem(UPDATED_KEY, String(Date.now()))
      }
    } catch {
      // The cookie is authoritative when storage is disabled.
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

const clearDisabledCookies = (prefs: CookiePreferences) => {
  if (prefs.analytics && prefs.preferences) {
    return
  }
  const { hostname } = window.location
  const domains = new Set(['', hostname, hostname.split('.').slice(-2).join('.')])
  for (const name of Object.keys(Cookies.get())) {
    const removeAnalytics = !prefs.analytics && (name === '_ga' || name.startsWith('_ga_'))
    const removePreference = !prefs.preferences && name === 'theme'
    if (removeAnalytics || removePreference) {
      for (const domain of domains) {
        Cookies.remove(name, { domain, path: '/' })
      }
    }
  }
}

const updatePreferences = (preferences: CookiePreferences) => {
  const prefs = { ...preferences, necessary: true }
  const value = JSON.stringify(prefs)
  try {
    Cookies.set(COOKIE_PREFERENCES_KEY, value, { expires: 365, path: '/', sameSite: 'Lax' })
    clearDisabledCookies(prefs)
  } catch {
    // Safari and embedded browsers can deny writes. Never enable analytics
    // unless the opt-in can also be read back from this document.
  }
  const stored = readConsent()
  const applied = stored.preferences
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(applied))
    localStorage.setItem(UPDATED_KEY, String(Date.now()))
  } catch {
    // Blocked local storage must not prevent the current page applying consent.
  }
  window.dispatchEvent(new Event(CONSENT_EVENT))
}

export const useCookiePreferences = () => {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  return { ...state, updatePreferences }
}

export const analyticsEnabled = () => getSnapshot().preferences.analytics

export const showCookieConsentBanner = () => {
  window.dispatchEvent(new Event(COOKIE_EVENTS.SHOW_BANNER))
}

export const showCookieConsentSettings = () => {
  window.dispatchEvent(new Event(COOKIE_EVENTS.SHOW_SETTINGS))
}
