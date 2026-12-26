// This file configures the initialization of Sentry on the client.
// The config you add here will be used whenever a users loads a page in their browser.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import { addIntegration, init } from '@sentry/nextjs'

import {
  importOptional,
  isChunkLoadError,
  isRecoveringFromChunkError,
  reloadOnChunkError,
} from '@/lib/chunk-reload'
import { analyticsEnabled, subscribeToConsent } from '@/lib/cookie-manager'
import { dropExtensionNoise } from '@/lib/sentry-client-filters'
import { sharedSentryOptions } from '@/lib/sentry-options'
import { createReplayGate } from '@/lib/sentry-replay'
import { traceSampleRate } from '@/lib/sentry-trace-rate'
import { redactEvent, redactSpan } from '@/lib/sentry-url-privacy'
import { guardDomAgainstTranslation } from '@/lib/translate-dom-guard'

export { captureRouterTransitionStart as onRouterTransitionStart } from '@sentry/nextjs'

guardDomAgainstTranslation()
reloadOnChunkError()

const SENTRY_DSN = process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN

if (SENTRY_DSN !== undefined && SENTRY_DSN !== '') {
  init({
    ...sharedSentryOptions,
    beforeSend: (event, hint) => {
      if (
        isChunkLoadError(hint.originalException) &&
        isRecoveringFromChunkError(() => window.sessionStorage, Date.now())
      ) {
        return null
      }
      const kept = dropExtensionNoise(event, hint)
      return kept === null ? null : redactEvent(kept)
    },
    beforeSendSpan: redactSpan,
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
    // Replay itself is loaded and added below, once the visitor allows analytics.
    replaysOnErrorSampleRate: 1,
    replaysSessionSampleRate: 0,
    tracesSampleRate: traceSampleRate(
      typeof window === 'undefined' ? '' : window.location.pathname,
    ),
  })

  if (typeof window !== 'undefined') {
    const setReplay = createReplayGate(async () => {
      const { replayIntegration } = await importOptional(
        async () => await import('@/lib/sentry-replay-integration'),
      )
      return () => {
        const replay = replayIntegration({ blockAllMedia: true, maskAllText: true })
        addIntegration(replay)
        return replay
      }
    })

    let { pathname } = window.location
    const updateReplay = () => {
      setReplay(analyticsEnabled() && !pathname.startsWith('/overlay'))
    }
    const handleNavigation = (url: URL) => {
      ;({ pathname } = url)
      updateReplay()
    }

    subscribeToConsent(updateReplay)
    // vinext doesn't fire a navigation for the initial page load.
    updateReplay()

    if (window.navigation === undefined) {
      // Fallback for browsers that do not support the Navigation API
      const handleFallbackNavigation = () => {
        handleNavigation(new URL(window.location.href))
      }

      window.addEventListener('popstate', handleFallbackNavigation)
      window.addEventListener('hashchange', handleFallbackNavigation)
    } else {
      window.navigation.addEventListener(
        'navigate',
        (event: Event & { destination: { url: string } }) => {
          handleNavigation(new URL(event.destination.url))
        },
      )
    }
  }
}
