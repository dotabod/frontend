import { createHash } from 'node:crypto'

import type { Prisma } from '@prisma/client'
import type { NextApiRequest, NextApiResponse } from 'next'
import NextAuth from 'next-auth'
import { decode, encode } from 'next-auth/jwt'
import { createMocks } from 'node-mocks-http'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { chatVerifyScopes, defaultScopes } from '@/lib/auth-scopes'
import prisma from '@/lib/db'

const secret = 'manage-channel-fixture'
const csrf = 'csrf-fixture'
const csrfHash = createHash('sha256').update(`${csrf}${secret}`).digest('hex')
const sessionCookie = 'next-auth.session-token'
const claims = { image: '', locale: '', name: '', scope: '', twitchId: '1' }
const ownSession = { ...claims, id: 'manager', isImpersonating: false }
const managingSession = { ...claims, id: 'channel-a', isImpersonating: true, managerId: 'manager' }

const startManaging = async (token: Parameters<typeof encode>[0]['token']) => {
  // Auth providers validate configuration on import, after the test env is set.
  const { authOptions } = await import('@/lib/auth')
  const cookies = {
    'next-auth.csrf-token': `${csrf}|${csrfHash}`,
    [sessionCookie]: await encode({ secret, token }),
  }
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
    body: { channelToImpersonate: '123', csrfToken: csrf },
    cookies,
    headers: {
      cookie: Object.entries(cookies)
        .map(([name, value]) => `${name}=${value}`)
        .join('; '),
    },
    method: 'POST',
    query: { nextauth: ['callback', 'impersonate'] },
  })
  await NextAuth(req, res, { ...authOptions, secret })
  const issued = [res.getHeader('Set-Cookie')]
    .flat()
    .map(String)
    .find((cookie) => cookie.startsWith(`${sessionCookie}=`))
  return {
    location: String(res.getHeader('Location')),
    token: await decode({ secret, token: issued?.split(';')[0]?.slice(sessionCookie.length + 1) }),
  }
}

const working = { lookup: 200, refresh: 200, scope: defaultScopes, validate: 200 }
let twitch = working
const twitchStatus = (path: string) => {
  if (path === '/helix/moderation/channels') {
    return twitch.lookup
  }
  return path === '/oauth2/token' ? twitch.refresh : twitch.validate
}

describe('signing in to manage a channel', () => {
  const users: {
    findFirst: (args: Prisma.UserFindFirstArgs) => Promise<object | null>
    findUnique: (args: Prisma.UserFindUniqueArgs) => Promise<object | null>
  } = prisma.user
  const accounts: {
    findFirst: (args: Prisma.AccountFindFirstArgs) => Promise<object | null>
    findMany: (args: Prisma.AccountFindManyArgs) => Promise<object[]>
    findUnique: (args: Prisma.AccountFindUniqueArgs) => Promise<object | null>
  } = prisma.account
  const moderators: {
    findFirst: (args: Prisma.ApprovedModeratorFindFirstArgs) => Promise<object | null>
  } = prisma.approvedModerator
  const findUser = vi.spyOn(users, 'findUnique')
  let admin: object | null = null

  beforeEach(() => {
    twitch = working
    vi.stubEnv('TWITCH_CLIENT_ID', 'test-client-id')
    vi.stubEnv('TWITCH_CLIENT_SECRET', 'test-client-secret')
    vi.stubEnv('NEXTAUTH_SECRET', secret)
    vi.stubEnv('NEXTAUTH_URL', 'http://localhost:3000')
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockImplementation(
        async (input) =>
          await Promise.resolve(
            Response.json(
              {
                access_token: 'new',
                data: [{ broadcaster_id: '123', broadcaster_login: 'b', broadcaster_name: 'B' }],
                refresh_token: 'new',
              },
              {
                status: twitchStatus(
                  new URL(input instanceof Request ? input.url : input).pathname,
                ),
              },
            ),
          ),
      ),
    )
    findUser.mockReset().mockResolvedValue({ bannedAt: null })
    admin = null
    // The admin lookup finds nobody by default. The others read the manager's token, then the channel.
    vi.spyOn(users, 'findFirst').mockImplementation(
      async ({ where }) =>
        await Promise.resolve(
          where?.admin
            ? admin
            : {
                Account: {
                  access_token: 'token',
                  providerAccountId: '123',
                  refresh_token: 'refresh',
                  scope: twitch.scope,
                },
              },
        ),
    )
    vi.spyOn(accounts, 'findFirst').mockResolvedValue({ userId: 'channel-b' })
    vi.spyOn(accounts, 'findMany').mockResolvedValue([{ providerAccountId: '123', user: {} }])
    vi.spyOn(accounts, 'findUnique').mockResolvedValue({ user: { id: 'channel-b', name: 'b' } })
    vi.spyOn(moderators, 'findFirst').mockResolvedValue({ moderatorChannelId: 1 })
  })

  it('refuses a banned manager', async () => {
    findUser.mockResolvedValue({ bannedAt: new Date() })

    const { location, token } = await startManaging(ownSession)

    expect(location).toContain('error=ACCOUNT_BANNED')
    expect(token).toBeNull()
    expect(findUser).toHaveBeenCalledExactlyOnceWith({
      select: { bannedAt: true },
      where: { id: 'manager' },
    })
  })

  it('records an ordinary manager', async () => {
    const { location, token } = await startManaging(ownSession)

    expect(location).not.toContain('error')
    expect(token).toMatchObject({ id: 'channel-b', isImpersonating: true, managerId: 'manager' })
  })

  it.each([
    { name: 'a missing permission', state: { scope: chatVerifyScopes } },
    { name: 'a rejected token', state: { lookup: 401 } },
    { name: 'a forbidden lookup', state: { lookup: 403 } },
    { name: 'a revoked refresh token', state: { refresh: 400, validate: 401 } },
  ])('asks the manager to sign in with Twitch again after $name', async ({ state }) => {
    twitch = { ...working, ...state }

    const { location, token } = await startManaging(ownSession)

    expect(location).toContain('error=TWITCH_SIGN_IN_REQUIRED')
    expect(token).toBeNull()
  })

  it.each([
    { name: 'a failed lookup', state: { lookup: 503 } },
    { name: 'a rate limit', state: { lookup: 429 } },
    { name: 'a failed token check', state: { validate: 503 } },
    { name: 'a failed token refresh', state: { refresh: 503, validate: 401 } },
  ])('asks the manager to try again after $name', async ({ state }) => {
    twitch = { ...working, ...state }

    const { location, token } = await startManaging(ownSession)

    expect(location).toContain('error=MODERATOR_CHECK_FAILED')
    expect(token).toBeNull()
  })

  it('asks the manager to try again when Twitch cannot be reached', async () => {
    vi.mocked(fetch).mockRejectedValue(new Error('timed out'))

    const { location, token } = await startManaging(ownSession)

    expect(location).toContain('error=MODERATOR_CHECK_FAILED')
    expect(token).toBeNull()
  })

  it('lets an admin switch without the permission or the lookup', async () => {
    admin = { id: 'manager' }
    twitch = { ...working, lookup: 503, scope: chatVerifyScopes }

    const { location, token } = await startManaging(ownSession)

    expect(location).not.toContain('error')
    expect(token).toMatchObject({ id: 'channel-b', managerId: 'manager' })
  })

  it('does not start managing another channel from a managed session', async () => {
    const { location, token } = await startManaging(managingSession)

    expect(location).toContain('error=ACCESS_DENIED')
    expect(token).toBeNull()
    expect(findUser).not.toHaveBeenCalled()
  })

  it('sends the browser neither the channel ID nor the manager ID', async () => {
    const { authOptions } = await import('@/lib/auth')
    const { getServerSession } = await import('next-auth/next')
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      cookies: { [sessionCookie]: await encode({ secret, token: managingSession }) },
    })

    const session = await getServerSession(req, res, authOptions)

    expect(session?.user.isImpersonating).toBeTruthy()
    expect(session?.user).not.toHaveProperty('managerId')
    expect(JSON.stringify(session)).not.toContain('channel-a')
    await expect(decode({ secret, token: session?.user.id })).resolves.toMatchObject({
      id: 'channel-a',
      managerId: 'manager',
    })
  })
})
