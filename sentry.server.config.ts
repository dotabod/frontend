// This file configures the initialization of Sentry on the server.
// The config you add here will be used whenever the server handles a request.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import { init } from '@sentry/nextjs'

import { serverSentryOptions } from './src/lib/server/sentry-options'

const SENTRY_DSN = process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN

if (SENTRY_DSN !== undefined && SENTRY_DSN !== '') {
  init({
    ...serverSentryOptions,
    debug: false,
    dsn: SENTRY_DSN,
  })
}
