import { randomInt } from 'node:crypto'

import { encode } from 'next-auth/jwt'

import { defaultScopes } from '../../../../src/lib/auth-scopes.ts'

/**
 * @param {string | undefined} raw - Address to check.
 * @param {string} label - Name used in the error.
 */
export const requireLocal = (raw, label) => {
  if (!raw) {
    throw new Error(`${label} is required`)
  }
  const { hostname } = new URL(raw)
  if (!['127.0.0.1', 'localhost'].includes(hostname)) {
    throw new Error(`${label} must be local, not ${hostname}`)
  }
  return raw
}

// The dashboard signs out anyone without an account row, with requires_refresh set, or without the
// streamer scopes. See check-requires-refresh and use-maybe-signout.ts.
/** @param {string} userId - Owner of the account. */
export const fixtureAccount = (userId) => ({
  access_token: 'local-fixture',
  provider: 'twitch',
  providerAccountId: String(randomInt(1_000_000_000, 2_000_000_000)),
  refresh_token: 'local-fixture',
  requires_refresh: false,
  scope: defaultScopes,
  type: 'oauth',
  userId,
})

/** The session cookie the jwt() callback in src/lib/auth.ts would have issued. */
export const sessionCookie = async ({ account, secret, user }) => ({
  name: 'next-auth.session-token',
  value: await encode({
    secret,
    token: {
      email: user.email ?? `${user.name}@example.test`,
      id: user.id,
      image: user.image ?? '',
      isImpersonating: false,
      locale: user.locale,
      name: user.displayName ?? user.name,
      role: 'user',
      scope: account.scope,
      twitchId: account.providerAccountId,
    },
  }),
})
