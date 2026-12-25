import { createHash } from 'node:crypto'

import type { Prisma, User } from '@prisma/client'
import type {
  GetServerSidePropsContext,
  GetServerSidePropsResult,
  NextApiRequest,
  NextApiResponse,
} from 'next'
import type { Session } from 'next-auth'
import NextAuth from 'next-auth'
import { decode, encode } from 'next-auth/jwt'
import type { JWT } from 'next-auth/jwt'
import { isSerializableProps } from 'next/dist/lib/is-serializable-props'
import { createMocks } from 'node-mocks-http'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createMockSession } from '@/__tests__/utils/mock-factories'
import prisma from '@/lib/db'

const secret = 'dashboard-access-fixture'

const dashboardRequest = async (
  id?: string,
  claims?: Partial<JWT>,
  options?: { requireAdmin?: boolean },
) => {
  // Auth providers validate configuration on import, after the test env is set.
  const { requireDashboardAccess } = await import('@/lib/server/dashboard-access')
  const { req, res } = createMocks<
    GetServerSidePropsContext['req'],
    GetServerSidePropsContext['res']
  >()
  if (id !== undefined) {
    const { data } = createMockSession()
    req.cookies['__Secure-next-auth.session-token'] = await encode({
      secret,
      token: { ...data.user, id, ...(claims ?? { role: 'user' }) },
    })
  }
  return await requireDashboardAccess(options)({ query: {}, req, res, resolvedUrl: '/dashboard' })
}

const sessionFrom = async (result: GetServerSidePropsResult<{ session?: Session }>) => {
  const props = 'props' in result ? await result.props : {}
  if (!props.session) {
    throw new Error('Expected a session in the page props')
  }
  return props.session
}

describe('requireDashboardAccess', () => {
  const users: {
    findUnique: (args: Prisma.UserFindUniqueArgs) => Promise<Pick<User, 'bannedAt'> | null>
  } = prisma.user
  const findUnique = vi.spyOn(users, 'findUnique')

  beforeEach(() => {
    vi.stubEnv('TWITCH_CLIENT_ID', 'test-client-id')
    vi.stubEnv('TWITCH_CLIENT_SECRET', 'test-client-secret')
    vi.stubEnv('NEXTAUTH_SECRET', secret)
    vi.stubEnv('NEXTAUTH_URL', 'https://example.test')
    findUnique.mockResolvedValue(null)
  })

  it('redirects to /error?error=ACCOUNT_BANNED when users.bannedAt is set', async () => {
    findUnique.mockResolvedValue({ bannedAt: new Date() })

    const result = await dashboardRequest('user-banned')

    expect(result).toStrictEqual({
      redirect: { destination: '/error?error=ACCOUNT_BANNED', permanent: false },
    })
  })

  it('returns the session when bannedAt is null', async () => {
    findUnique.mockResolvedValue({ bannedAt: null })

    const result = await dashboardRequest('user-ok')

    const { data } = createMockSession()
    const session = await sessionFrom(result)
    expect(session.user).toStrictEqual({ ...data.user, id: 'user-ok', role: 'user' })
    expect(Date.parse(session.expires)).toBeGreaterThan(Date.now())
    expect(findUnique).toHaveBeenCalledExactlyOnceWith({
      select: { bannedAt: true },
      where: { id: 'user-ok' },
    })
  })

  it('returns only a redirect to chatters', async () => {
    const result = await dashboardRequest('user-chatter', { role: 'chatter' })

    expect(result).toStrictEqual({
      redirect: { destination: '/verify?error=chatter', permanent: false },
    })
  })

  it('returns only a redirect to non-admins on admin pages', async () => {
    const result = await dashboardRequest('user-plain', { role: 'user' }, { requireAdmin: true })

    expect(result).toStrictEqual({ redirect: { destination: '/404', permanent: false } })
  })

  it('returns a managed channel with its encrypted ID and never the raw one', async () => {
    findUnique.mockResolvedValue({ bannedAt: null })
    const result = await dashboardRequest('managed-channel-id', {
      isImpersonating: true,
      managerId: 'manager-id',
    })

    expect(JSON.stringify(result)).not.toContain('managed-channel-id')
    expect(JSON.stringify(result)).not.toContain('manager-id')
    const { user } = await sessionFrom(result)
    expect(user).toHaveProperty('isImpersonating', true)
    await expect(decode({ secret, token: user.id })).resolves.toMatchObject({
      id: 'managed-channel-id',
    })
  })

  it('returns serializable props for a token with no role', async () => {
    const result = await dashboardRequest('user-ok', {})

    const session = await sessionFrom(result)
    expect(session.user).not.toHaveProperty('role')
    expect(() => isSerializableProps('/dashboard', 'getServerSideProps', { session })).not.toThrow()
  })

  describe('while managing a channel', () => {
    const managing = { isImpersonating: true, managerId: 'manager' }
    it.each(['manager', 'channel'])('blocks when the %s is banned', async (bannedId) => {
      findUnique.mockImplementation(
        async ({ where }) =>
          await Promise.resolve({ bannedAt: where.id === bannedId ? new Date() : null }),
      )

      await expect(dashboardRequest('channel', managing)).resolves.toStrictEqual({
        redirect: { destination: '/error?error=ACCOUNT_BANNED', permanent: false },
      })
    })

    it('lets an ordinary manager through without exposing either ID', async () => {
      findUnique.mockResolvedValue({ bannedAt: null })

      const { user } = await sessionFrom(await dashboardRequest('channel', managing))
      expect(user).toHaveProperty('isImpersonating', true)
      expect(user).not.toHaveProperty('managerId')
      expect(findUnique.mock.calls.map(([{ where }]) => where.id)).toStrictEqual([
        'channel',
        'manager',
      ])
    })

    it('asks for a new sign-in when the session does not name its manager', async () => {
      await expect(dashboardRequest('channel', { isImpersonating: true })).resolves.toStrictEqual({
        redirect: { destination: '/api/auth/signout?callbackUrl=%2Flogin', permanent: false },
      })
      expect(findUnique).not.toHaveBeenCalled()
    })

    it('ends a session that does not name its manager without a redirect loop', async () => {
      const { authOptions } = await import('@/lib/auth')
      const { getServerSideProps: login } = await import('@/pages/login')
      const { data } = createMockSession()
      const name = '__Secure-next-auth.session-token'
      const token = await encode({
        secret,
        token: { ...data.user, id: 'channel', isImpersonating: true, role: 'user' },
      })
      const csrf = 'csrf'
      const csrfHash = createHash('sha256').update(`${csrf}${secret}`).digest('hex')
      const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
        body: { callbackUrl: '/login', csrfToken: csrf },
        cookies: { '__Host-next-auth.csrf-token': `${csrf}|${csrfHash}`, [name]: token },
        method: 'POST',
        query: { nextauth: ['signout'] },
      })
      await NextAuth(req, res, { ...authOptions, secret })

      const cookies = [res.getHeader('Set-Cookie')].flat().map(String)
      expect(cookies.find((cookie) => cookie.startsWith(`${name}=`))).toContain('Max-Age=0')
      expect(String(res.getHeader('Location'))).toMatch(/\/login$/u)

      const page = createMocks<GetServerSidePropsContext['req'], GetServerSidePropsContext['res']>()
      await expect(
        login({ query: {}, req: page.req, res: page.res, resolvedUrl: '/login' }),
      ).resolves.toStrictEqual({ props: { session: null } })
    })

    it('asks for a new sign-in when the channel ID cannot be decrypted', async () => {
      const { authOptions } = await import('@/lib/auth')
      const { data } = createMockSession()
      const session = vi.spyOn(authOptions.callbacks ?? {}, 'session').mockResolvedValue({
        ...data,
        user: { ...data.user, id: 'not-a-token', isImpersonating: true },
      })
      try {
        await expect(dashboardRequest('channel', managing)).resolves.toStrictEqual({
          redirect: { destination: '/api/auth/signout?callbackUrl=%2Flogin', permanent: false },
        })
        expect(findUnique).not.toHaveBeenCalled()
      } finally {
        session.mockRestore()
      }
    })
  })

  it('redirects to /login when there is no session (skips ban check entirely)', async () => {
    const result = await dashboardRequest()

    expect(result).toStrictEqual({ redirect: { destination: '/login', permanent: false } })
    expect(findUnique).not.toHaveBeenCalled()
  })
})
