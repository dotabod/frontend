// This file configures the initialization of Sentry for edge features (middleware, edge routes, and so on).
// The config you add here will be used whenever one of the edge features is loaded.
// Note that this config is unrelated to the Vercel Edge Runtime and is also required when running locally.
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
