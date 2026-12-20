import { Button } from 'antd'
import { Cookie } from 'lucide-react'
import Link from 'next/link'
import { lazy, Suspense, useEffect, useState } from 'react'

import { COOKIE_EVENTS, useCookiePreferences } from '@/lib/cookie-manager'
import type { CookiePreferences } from '@/lib/cookie-manager'

// The banner needs only the three actions. Load the policy tables when the drawer opens.
const CookieSettings = lazy(async () => await import('./cookie-settings'))

// Define window with our custom properties
declare global {
  interface Window {
    _ga_enabled?: boolean
    _hubspot_enabled?: boolean
    gtag?: (command: string, ...args: unknown[]) => void
    HubSpotConsentConfig?: {
      setTrackingCookiesAllowed: (allowed: boolean) => void
    }
  }
}

const CookieConsent = () => {
  const [forceShow, setForceShow] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const { preferences, updatePreferences, loaded, hasConsented } = useCookiePreferences()
  const visible = forceShow || (loaded && !hasConsented)

  // Listen for global events
  useEffect(() => {
    const handleShowBanner = () => {
      setForceShow(true)
      setShowSettings(false)
    }

    const handleShowSettings = () => {
      setShowSettings(true)
    }

    window.addEventListener(COOKIE_EVENTS.SHOW_BANNER, handleShowBanner)
    window.addEventListener(COOKIE_EVENTS.SHOW_SETTINGS, handleShowSettings)

    return () => {
      window.removeEventListener(COOKIE_EVENTS.SHOW_BANNER, handleShowBanner)
      window.removeEventListener(COOKIE_EVENTS.SHOW_SETTINGS, handleShowSettings)
    }
  }, [])

  const handleAcceptAll = () => {
    const allAccepted = {
      analytics: true,
      marketing: true,
      necessary: true,
      preferences: true,
    }
    updatePreferences(allAccepted)
    setForceShow(false)
    setShowSettings(false)
  }

  const handleSavePreferences = (draft: CookiePreferences) => {
    updatePreferences(draft)
    setForceShow(false)
    setShowSettings(false)
  }

  const handleRejectAll = () => {
    const allRejected = {
      analytics: false,
      marketing: false,
      // Necessary cookies are always accepted
      necessary: true,
      preferences: false,
    }
    updatePreferences(allRejected)
    setForceShow(false)
    setShowSettings(false)
  }

  const handleManagePreferences = () => {
    setShowSettings(true)
  }

  return (
    <>
      {visible && !showSettings && (
        <section
          aria-label='Cookie consent'
          className='animate-fade-in fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[1001] max-w-[420px] rounded-lg border border-gray-700 bg-gray-800 p-4 shadow-xl sm:start-4 sm:end-auto sm:w-[420px]'
        >
          <div className='flex items-start gap-2.5'>
            <Cookie aria-hidden className='mt-0.5 h-4 w-4 shrink-0 text-gray-400' />
            <div className='min-w-0'>
              <p className='text-sm font-medium text-gray-100'>Cookie preferences</p>
              <p className='mt-1 text-sm leading-snug text-gray-300'>
                We use necessary cookies to run the site, and optional analytics and marketing
                cookies if you allow them. See our{' '}
                <Link
                  href='/cookies'
                  prefetch={false}
                  className='text-purple-300 underline underline-offset-2 hover:text-purple-200'
                >
                  Cookie Policy
                </Link>
                .
              </p>
            </div>
          </div>
          <div className='mt-3 flex flex-wrap gap-2'>
            <Button size='small' type='primary' onClick={handleAcceptAll}>
              Accept all
            </Button>
            <Button size='small' onClick={handleRejectAll}>
              Reject non-essential
            </Button>
            <Button size='small' type='text' onClick={handleManagePreferences}>
              Customize
            </Button>
          </div>
        </section>
      )}

      {showSettings && (
        <Suspense fallback={<output>Loading cookie preferences…</output>}>
          <CookieSettings
            initial={preferences}
            onAccept={handleAcceptAll}
            onReject={handleRejectAll}
            onSave={handleSavePreferences}
            onClose={() => {
              setShowSettings(false)
            }}
          />
        </Suspense>
      )}
    </>
  )
}

export default CookieConsent
