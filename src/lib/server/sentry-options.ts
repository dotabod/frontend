import { flush } from '@sentry/nextjs'
import type { Breadcrumb, ErrorEvent } from '@sentry/nextjs'
import { getRequestExecutionContext } from 'vinext/shims/request-context'

import { sharedSentryOptions } from '../sentry-options'
import { redactEvent } from '../sentry-url-privacy'

export const serverSentryOptions = {
  ...sharedSentryOptions,
  // Server logs name users by ID, and an ID is also that user's overlay token. Sentry would
  // attach every earlier line of the request to the error.
  beforeBreadcrumb: (breadcrumb: Breadcrumb) =>
    breadcrumb.category === 'console' ? null : breadcrumb,
  // On Workers the SDK only queues an event. Nothing leaves until something flushes, and the
  // request has to stay alive for that.
  beforeSend: (event: ErrorEvent) => {
    getRequestExecutionContext()?.waitUntil(flush(2000))
    return redactEvent(event)
  },
  // Errors only. Sentry 11 registers a tracer that vinext calls several times per request, and
  // the spans add Worker CPU to every route, sampled or not. Leave the sample rate unset too.
  enableOpenTelemetrySetup: false,
}
