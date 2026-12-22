// This file configures the initialization of Sentry on the client.
// The config you add here will be used whenever a users loads a page in their browser.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import { init, replayIntegration } from '@sentry/nextjs'

import { reloadOnChunkError } from '@/lib/chunk-reload'
import { dropExtensionNoise } from '@/lib/sentry-client-filters'
import { sharedSentryOptions } from '@/lib/sentry-options'
import { guardDomAgainstTranslation } from '@/lib/translate-dom-guard'

export { captureRouterTransitionStart as onRouterTransitionStart } from '@sentry/nextjs'

guardDomAgainstTranslation()
reloadOnChunkError()

const SENTRY_DSN = process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN

if (SENTRY_DSN !== undefined && SENTRY_DSN !== '') {
  const replay = replayIntegration({
    blockAllMedia: false,
    maskAllText: false,
  })

  const handleNavigation = function handleNavigation(url: URL) {
    try {
      if (url.pathname.startsWith('/overlay')) {
        void replay.stop()
      } else {
        replay.start()
      }
    } catch {
      // Navigation can race replay teardown.
    }
  }

  init({
    ...sharedSentryOptions,
    beforeSend: dropExtensionNoise,
    debug: false,
    dsn: SENTRY_DSN,
    // Auto-installer polls http://localhost:<port>/status until the local
    // helper is running. Failures are expected and handled at the call site
    // (WindowsInstaller.tsx), but extensions that wrap window.fetch can
    // surface them as global unhandled rejections.
    ignoreErrors: [
      /Failed to fetch \(localhost:/iu,
      /NetworkError when attempting to fetch resource\.? \(localhost:/iu,
    ],
    integrations: [replay],
    replaysOnErrorSampleRate: 1,
    replaysSessionSampleRate: 0,
    tracesSampleRate: 0.5,
  })

  if (typeof window !== 'undefined') {
    // vinext doesn't fire a navigation for the initial page load, so the
    // listener below never sees an overlay that OBS opens directly.
    if (window.location.pathname.startsWith('/overlay')) {
      void replay.stop()
    }

    if (window.navigation === undefined) {
      // Fallback for browsers that do not support the Navigation API
      const handleFallbackNavigation = () => {
        const url = new URL(window.location.href)
        handleNavigation(url)
      }

      window.addEventListener('popstate', handleFallbackNavigation)
      window.addEventListener('hashchange', handleFallbackNavigation)
    } else {
      // Use the Navigation API if available
      window.navigation.addEventListener(
        'navigate',
        (event: Event & { destination: { url: string } }) => {
          const url = new URL(event.destination.url)
          handleNavigation(url)
        },
      )
    }
  }
}
