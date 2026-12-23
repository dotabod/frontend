import { describe, expect, it } from 'vitest'

import {
  ACCESS_DENIED_REDIRECT,
  resolveOAuthCallbackShortCircuit,
  SIGN_IN_EXPIRED_REDIRECT,
} from '@/lib/oauth-callback-guard'

const STATE_COOKIE = '__Secure-next-auth.state'
const SESSION_COOKIE = '__Secure-next-auth.session-token'

const callbackRequest = (
  query: Record<string, string | string[]>,
  cookies: Record<string, string> = {},
  method = 'GET',
) => ({
  cookies,
  method,
  query: { nextauth: ['callback', 'twitch'], ...query },
})

describe(resolveOAuthCallbackShortCircuit, () => {
  it('sends a streamer who cancelled on Twitch to the login page without an error', () => {
    const result = resolveOAuthCallbackShortCircuit(
      callbackRequest(
        { error: 'access_denied', error_description: 'The user denied you access' },
        { [STATE_COOKIE]: 'signed-state' },
      ),
    )

    expect(result).toStrictEqual({
      hasSession: false,
      location: ACCESS_DENIED_REDIRECT,
      reason: 'access_denied',
    })
  })

  it('sends a callback whose state cookie is gone back to sign in again', () => {
    const result = resolveOAuthCallbackShortCircuit(callbackRequest({ code: 'abc', state: 'xyz' }))

    expect(result).toStrictEqual({
      hasSession: false,
      location: SIGN_IN_EXPIRED_REDIRECT,
      reason: 'state_missing',
    })
  })

  it('notes a session, including a chunked one, on a repeated callback', () => {
    const result = resolveOAuthCallbackShortCircuit(
      callbackRequest({ code: 'abc', state: 'xyz' }, { [`${SESSION_COOKIE}.0`]: 'jwt-part' }),
    )

    expect(result).toMatchObject({ hasSession: true, reason: 'state_missing' })
  })

  it('sends a callback opened with nothing from Twitch to sign in again', () => {
    expect(resolveOAuthCallbackShortCircuit(callbackRequest({}))).toStrictEqual({
      hasSession: false,
      location: SIGN_IN_EXPIRED_REDIRECT,
      reason: 'empty_callback',
    })
  })

  it('leaves a callback without a code to NextAuth when sign-in had started', () => {
    expect(
      resolveOAuthCallbackShortCircuit(callbackRequest({}, { [STATE_COOKIE]: 'signed-state' })),
    ).toBeNull()
  })

  it('leaves a normal callback to NextAuth', () => {
    expect(
      resolveOAuthCallbackShortCircuit(
        callbackRequest({ code: 'abc', state: 'xyz' }, { [STATE_COOKIE]: 'signed-state' }),
      ),
    ).toBeNull()
    expect(
      resolveOAuthCallbackShortCircuit(
        callbackRequest({ code: 'abc', state: 'xyz' }, { 'next-auth.state': 'signed-state' }),
      ),
    ).toBeNull()
  })

  it('leaves other provider errors and other auth routes to NextAuth', () => {
    expect(resolveOAuthCallbackShortCircuit(callbackRequest({ error: 'server_error' }))).toBeNull()
    expect(
      resolveOAuthCallbackShortCircuit(callbackRequest({ code: 'abc' }, {}, 'POST')),
    ).toBeNull()
    expect(
      resolveOAuthCallbackShortCircuit({
        cookies: {},
        method: 'GET',
        query: { code: 'abc', nextauth: ['session'] },
      }),
    ).toBeNull()
  })
})
