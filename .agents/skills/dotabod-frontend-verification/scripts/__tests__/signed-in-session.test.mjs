import { decode } from 'next-auth/jwt'
import { describe, expect, it } from 'vitest'

import { fixtureAccount, requireLocal, sessionCookie } from '../signed-in-session.mjs'

const user = { displayName: 'Max', email: null, id: 'user-1', image: null, locale: 'en', name: 'max' }

describe('signed-in fixture', () => {
  it('has an account the dashboard does not sign out', () => {
    const account = fixtureAccount(user.id)

    expect(account).toMatchObject({ requires_refresh: false, userId: user.id })
    // useMaybeSignout sends a session without this scope back to Twitch.
    expect(account.scope).toContain('moderator:read:followers')
    expect(Number(account.providerAccountId)).toBeGreaterThan(0)
  })

  it('issues a session for the seeded user and that account', async () => {
    const account = fixtureAccount(user.id)
    const { name, value } = await sessionCookie({ account, secret: 'local', user })

    expect(name).toBe('next-auth.session-token')
    await expect(decode({ secret: 'local', token: value })).resolves.toMatchObject({
      id: user.id,
      isImpersonating: false,
      role: 'user',
      scope: account.scope,
      twitchId: account.providerAccountId,
    })
  })

  it('accepts local addresses only', () => {
    expect(requireLocal('http://127.0.0.1:8787', 'site')).toBe('http://127.0.0.1:8787')
    expect(() => requireLocal('https://dotabod.com', 'site')).toThrow('site must be local')
    expect(() => requireLocal('postgresql://u:p@db.example.test/x', 'DATABASE_URL')).toThrow(
      'DATABASE_URL must be local',
    )
    expect(() => requireLocal(undefined, 'DATABASE_URL')).toThrow('DATABASE_URL is required')
  })
})
