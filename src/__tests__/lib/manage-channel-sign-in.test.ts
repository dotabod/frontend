import { createHash } from 'node:crypto'

import type { Prisma } from '@prisma/client'
import type { NextApiRequest, NextApiResponse } from 'next'
import NextAuth from 'next-auth'
import { decode, encode } from 'next-auth/jwt'
import { createMocks } from 'node-mocks-http'
import { beforeEach, describe, expect, it, vi } from 'vitest'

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

  beforeEach(() => {
    vi.stubEnv('TWITCH_CLIENT_ID', 'test-client-id')
    vi.stubEnv('TWITCH_CLIENT_SECRET', 'test-client-secret')
    vi.stubEnv('NEXTAUTH_SECRET', secret)
    vi.stubEnv('NEXTAUTH_URL', 'http://localhost:3000')
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockImplementation(
        async () =>
          await Promise.resolve(
            Response.json({
              data: [{ broadcaster_id: '123', broadcaster_login: 'b', broadcaster_name: 'B' }],
            }),
          ),
      ),
    )
    findUser.mockReset().mockResolvedValue({ bannedAt: null })
    // The admin lookup finds nobody. The others read the manager's token, then the channel.
    vi.spyOn(users, 'findFirst').mockImplementation(
      async ({ where }) =>
        await Promise.resolve(
          where?.admin ? null : { Account: { access_token: 'token', providerAccountId: '123' } },
        ),
    )
    vi.spyOn(accounts, 'findFirst').mockResolvedValue({ userId: 'channel-b' })
    vi.spyOn(accounts, 'findMany').mockResolvedValue([{ providerAccountId: '123', user: {} }])
    vi.spyOn(accounts, 'findUnique').mockResolvedValue({ user: { id: 'channel-b', name: 'b' } })
    vi.spyOn(moderators, 'findFirst').mockResolvedValue({ moderatorChannelId: 1 })
  })

  it.each([
    ['their own account', ownSession],
    ['another managed channel', managingSession],
  ])('refuses a banned manager coming from %s', async (_from, session) => {
    findUser.mockResolvedValue({ bannedAt: new Date() })

    const { location, token } = await startManaging(session)

    expect(location).toContain('error=ACCOUNT_BANNED')
    expect(token).toBeNull()
    expect(findUser).toHaveBeenCalledExactlyOnceWith({
      select: { bannedAt: true },
      where: { id: 'manager' },
    })
  })

  it.each([
    ['their own account', ownSession],
    ['another managed channel', managingSession],
  ])('records an ordinary manager coming from %s', async (_from, session) => {
    const { location, token } = await startManaging(session)

    expect(location).not.toContain('error')
    expect(token).toMatchObject({ id: 'channel-b', isImpersonating: true, managerId: 'manager' })
  })

  it('refuses a managed session that does not name its manager', async () => {
    const { location, token } = await startManaging({
      ...managingSession,
      managerId: '',
    })

    expect(location).toContain('error=ACCESS_DENIED')
    expect(token).toBeNull()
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
