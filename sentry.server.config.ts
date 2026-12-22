// This file configures the initialization of Sentry on the server.
// The config you add here will be used whenever the server handles a request.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import { init } from '@sentry/nextjs'

import { sharedSentryOptions } from './src/lib/sentry-options'

const SENTRY_DSN = process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN
const isProduction = process.env.NODE_ENV === 'production'
const defaultServerTraceSampleRate = isProduction ? 0.5 : 1

if (SENTRY_DSN !== undefined && SENTRY_DSN !== '') {
  init({
    ...sharedSentryOptions,
    debug: false,
    dsn: SENTRY_DSN,

    // Define how likely traces are sampled. Adjust this value in production, or use tracesSampler for greater control.
    tracesSampleRate: defaultServerTraceSampleRate,
    tracesSampler: (samplingContext) => {
      if (!isProduction) {
        return 1
      }

      const requestUrl = samplingContext.normalizedRequest?.url
      if (requestUrl?.includes('/api/settings') === true) {
        return 0
      }

      return defaultServerTraceSampleRate
    },
  })
}
