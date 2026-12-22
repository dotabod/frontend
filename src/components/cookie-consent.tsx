import { Button } from 'antd'
import { Cookie } from 'lucide-react'
import Link from 'next/link'
import { lazy, Suspense, useEffect, useState } from 'react'

import { SHOW_SETTINGS_EVENT, useCookiePreferences } from '@/lib/cookie-manager'
import type { CookiePreferences } from '@/lib/cookie-manager'

// The banner needs only the three actions. Load the policy tables when the drawer opens.
const CookieSettings = lazy(async () => await import('./cookie-settings'))

const CookieConsent = () => {
  const [showSettings, setShowSettings] = useState(false)
  const { preferences, updatePreferences, loaded, hasConsented, optedOut } = useCookiePreferences()
  // A browser that already sends an opt-out signal has answered the question.
  const visible = loaded && !hasConsented && !optedOut

  // Listen for global events
  useEffect(() => {
    const handleShowSettings = () => {
      setShowSettings(true)
    }

    window.addEventListener(SHOW_SETTINGS_EVENT, handleShowSettings)

    return () => {
      window.removeEventListener(SHOW_SETTINGS_EVENT, handleShowSettings)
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
    setShowSettings(false)
  }

  const handleSavePreferences = (draft: CookiePreferences) => {
    updatePreferences(draft)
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
                With your OK, we also use cookies for support chat, analytics and marketing. They
                stay off unless you allow them, and you can change your mind under Your Privacy
                Choices. See our{' '}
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
            <Button size='small' onClick={handleAcceptAll}>
              Accept all
            </Button>
            <Button size='small' onClick={handleRejectAll}>
              Reject all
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
            optedOut={optedOut}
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
