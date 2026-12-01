// Two OAuth callbacks are expected outcomes, not failures, but NextAuth logs both as errors and
// sends the visitor to a generic "couldn't log you in" message:
//
// - Twitch redirects with ?error=access_denied when the streamer presses Cancel on the consent
//   screen (Sentry DOTABOD-FRONTEND-10S).
// - The state cookie set when sign-in started is gone (Sentry DOTABOD-FRONTEND-107 and the
//   OAuthCallback "Login error" in DOTABOD-FRONTEND-108). The cookie is set correctly, so this is
//   the visitor's browser: the callback URL opened again from history or a second tab after the
//   first visit used the cookie up, sign-in left on Twitch for more than the cookie's 15 minutes,
//   or Twitch returning to a different browser or in-app webview than the one that started it.
//
// This decides, before NextAuth runs, where to send those visitors instead. /login shows a
// message they can act on, and already sends a signed-in visitor on to the dashboard.
const STATE_COOKIE_NAMES = new Set(['__Secure-next-auth.state', 'next-auth.state'])
// The session token is split into .0, .1, ... chunks when it is large.
const SESSION_COOKIE_PREFIXES = ['__Secure-next-auth.session-token', 'next-auth.session-token']

export const ACCESS_DENIED_REDIRECT = '/login?error=AccessDenied'
export const SIGN_IN_EXPIRED_REDIRECT = '/login?error=SignInExpired'

interface OAuthCallbackRequest {
  cookies: Partial<Record<string, string>>
  method?: string
  query: Partial<Record<string, string | string[]>>
}

export interface OAuthCallbackShortCircuit {
  location: string
  reason: 'access_denied' | 'state_missing'
  hasSession: boolean
}

const first = function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

const hasCookie = function hasCookie(
  cookies: OAuthCallbackRequest['cookies'],
  matches: (name: string) => boolean,
): boolean {
  return Object.entries(cookies).some(([name, value]) => Boolean(value) && matches(name))
}

export const resolveOAuthCallbackShortCircuit = function resolveOAuthCallbackShortCircuit(
  request: OAuthCallbackRequest,
): OAuthCallbackShortCircuit | null {
  if (request.method !== 'GET') {
    return null
  }
  const route = request.query.nextauth
  if (!Array.isArray(route) || route.join('/') !== 'callback/twitch') {
    return null
  }

  const hasSession = hasCookie(request.cookies, (name) =>
    SESSION_COOKIE_PREFIXES.some((prefix) => name.startsWith(prefix)),
  )

  const providerError = first(request.query.error)
  if (providerError === 'access_denied') {
    return { hasSession, location: ACCESS_DENIED_REDIRECT, reason: 'access_denied' }
  }
  // Any other provider error, or a callback without a code, is left to NextAuth to report.
  if (providerError !== undefined || first(request.query.code) === undefined) {
    return null
  }

  if (hasCookie(request.cookies, (name) => STATE_COOKIE_NAMES.has(name))) {
    return null
  }
  return { hasSession, location: SIGN_IN_EXPIRED_REDIRECT, reason: 'state_missing' }
}
