import { analyticsEnabled } from './cookie-manager'

type CheckoutEvent =
  | 'view_pricing'
  | 'checkout_sign_in'
  | 'begin_checkout'
  | 'checkout_unfinished'
  | 'checkout_completed'
  | 'plan_notice_click'

declare global {
  interface Window {
    // Google's tag creates this once it has loaded.
    google_tag_manager?: unknown
  }
}

const RETRY_MS = 500
const MAX_TRIES = 20

/**
 * Sends a checkout step to Google Analytics when the visitor allows analytics. The tag ignores plain
 * objects in its queue and drops events that arrive before its setup, so this waits for it to load.
 * No account details are sent.
 */
export const trackCheckout = function trackCheckout(
  event: CheckoutEvent,
  properties: Record<string, string | boolean> = {},
  tries = 0,
): void {
  if (!analyticsEnabled()) {
    return
  }
  if (window.gtag !== undefined && window.google_tag_manager !== undefined) {
    window.gtag('event', event, properties)
    return
  }
  if (tries < MAX_TRIES) {
    window.setTimeout(() => {
      trackCheckout(event, properties, tries + 1)
    }, RETRY_MS)
  }
}
