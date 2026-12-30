import { createHash } from 'node:crypto'

import type { Prisma, User } from '@prisma/client'
import type { NextApiRequest, NextApiResponse } from 'next'
import type { Session } from 'next-auth'
import NextAuth from 'next-auth'
import { decode, encode } from 'next-auth/jwt'
import type { JWT } from 'next-auth/jwt'
import 'next/dist/server/node-environment-baseline'
import type { WorkStore } from 'next/dist/server/app-render/work-async-storage.external'
import type { RequestStore } from 'next/dist/server/app-render/work-unit-async-storage.external'
import { HeadersAdapter } from 'next/dist/server/web/spec-extension/adapters/headers'
import { RequestCookiesAdapter } from 'next/dist/server/web/spec-extension/adapters/request-cookies'
import { NextRequest } from 'next/server'
import { createMocks } from 'node-mocks-http'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createMockSession } from '@/__tests__/utils/mock-factories'
import prisma from '@/lib/db'

const secret = 'dashboard-access-fixture'

// next/headers reads the request from these stores.
const renderFor = async <T>(request: NextRequest, render: () => Promise<T>) => {
  const { workAsyncStorage } =
    await import('next/dist/server/app-render/work-async-storage.external')
  const { workUnitAsyncStorage } =
    await import('next/dist/server/app-render/work-unit-async-storage.external')
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SAFETY: cookies() and headers() read only these fields.
  const work = { route: '/dashboard' } as WorkStore
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SAFETY: as above.
  const unit = {
    cookies: RequestCookiesAdapter.seal(request.cookies),
    headers: HeadersAdapter.seal(request.headers),
    phase: 'render',
    type: 'request',
  } as RequestStore
  return await workAsyncStorage.run(work, async () => await workUnitAsyncStorage.run(unit, render))
}

const pageRequest = async (id?: string, claims?: Partial<JWT>) => {
  const request = new NextRequest('https://example.test/dashboard')
  if (id !== undefined) {
    const { data } = createMockSession()
    const token = await encode({
      secret,
      token: { ...data.user, id, ...(claims ?? { role: 'user' }) },
    })
    request.cookies.set('__Secure-next-auth.session-token', token)
  }
  return request
}

const dashboardRequest = async (id?: string, claims?: Partial<JWT>) => {
  // Auth providers validate configuration on import, after the test env is set.
  const { checkDashboardAccess } = await import('@/lib/server/dashboard-access')
  const { readSession } = await import('@/lib/server/read-session')
  return await checkDashboardAccess(await readSession(await pageRequest(id, claims)))
}

const sessionFrom = (result: { redirect: string } | { session: Session }) => {
  if (!('session' in result)) {
    throw new Error('Expected a session')
  }
  return result.session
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

    expect(result).toStrictEqual({ redirect: '/error?error=ACCOUNT_BANNED' })
  })

  it('returns the session when bannedAt is null', async () => {
    findUnique.mockResolvedValue({ bannedAt: null })

    const result = await dashboardRequest('user-ok')

    const { data } = createMockSession()
    const session = sessionFrom(result)
    expect(session.user).toStrictEqual({ ...data.user, id: 'user-ok', role: 'user' })
    expect(Date.parse(session.expires)).toBeGreaterThan(Date.now())
    expect(findUnique).toHaveBeenCalledExactlyOnceWith({
      select: { bannedAt: true },
      where: { id: 'user-ok' },
    })
  })

  it('returns only a redirect to chatters', async () => {
    const result = await dashboardRequest('user-chatter', { role: 'chatter' })

    expect(result).toStrictEqual({ redirect: '/verify?error=chatter' })
  })

  it('returns only a 404 to non-admins on admin pages', async () => {
    const { requireDashboardAccess } = await import('@/lib/server/dashboard-access')
    const request = await pageRequest('user-plain', { role: 'user' })
    const access = async (options?: { requireAdmin?: boolean }) =>
      await renderFor(request, async () => await requireDashboardAccess(options))

    await expect(access({ requireAdmin: true })).rejects.toHaveProperty(
      'digest',
      'NEXT_HTTP_ERROR_FALLBACK;404',
    )
    await expect(access()).resolves.toHaveProperty('user.role', 'user')
  })

  it('returns a managed channel with its encrypted ID and never the raw one', async () => {
    findUnique.mockResolvedValue({ bannedAt: null })
    const result = await dashboardRequest('managed-channel-id', {
      isImpersonating: true,
      managerId: 'manager-id',
    })

    expect(JSON.stringify(result)).not.toContain('managed-channel-id')
    expect(JSON.stringify(result)).not.toContain('manager-id')
    const { user } = sessionFrom(result)
    expect(user).toHaveProperty('isImpersonating', true)
    await expect(decode({ secret, token: user.id })).resolves.toMatchObject({
      id: 'managed-channel-id',
    })
  })

  it('returns a serializable session for a token with no role', async () => {
    const result = await dashboardRequest('user-ok', {})

    const session = sessionFrom(result)
    expect(session.user.role).toBeUndefined()
    expect(structuredClone(session)).toStrictEqual(session)
  })

  describe('while managing a channel', () => {
    const managing = { isImpersonating: true, managerId: 'manager' }
    it.each(['manager', 'channel'])('blocks when the %s is banned', async (bannedId) => {
      findUnique.mockImplementation(
        async ({ where }) =>
          await Promise.resolve({ bannedAt: where.id === bannedId ? new Date() : null }),
      )

      await expect(dashboardRequest('channel', managing)).resolves.toStrictEqual({
        redirect: '/error?error=ACCOUNT_BANNED',
      })
    })

    it('lets an ordinary manager through without exposing either ID', async () => {
      findUnique.mockResolvedValue({ bannedAt: null })

      const { user } = sessionFrom(await dashboardRequest('channel', managing))
      expect(user).toHaveProperty('isImpersonating', true)
      expect(user).not.toHaveProperty('managerId')
      expect(findUnique.mock.calls.map(([{ where }]) => where.id)).toStrictEqual([
        'channel',
        'manager',
      ])
    })

    it('asks for a new sign-in when the session does not name its manager', async () => {
      await expect(dashboardRequest('channel', { isImpersonating: true })).resolves.toStrictEqual({
        redirect: '/api/auth/signout?callbackUrl=%2Flogin',
      })
      expect(findUnique).not.toHaveBeenCalled()
    })

    it('ends a session that does not name its manager without a redirect loop', async () => {
      const { authOptions } = await import('@/lib/auth')
      const { loginDestination } = await import('@/app/(site)/(default)/login/login-destination')
      const { readSession } = await import('@/lib/server/read-session')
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

      expect(loginDestination(await readSession(await pageRequest()))).toBeNull()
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
          redirect: '/api/auth/signout?callbackUrl=%2Flogin',
        })
        expect(findUnique).not.toHaveBeenCalled()
      } finally {
        session.mockRestore()
      }
    })
  })

  it('redirects to /login when there is no session (skips ban check entirely)', async () => {
    const result = await dashboardRequest()

    expect(result).toStrictEqual({ redirect: '/login' })
    expect(findUnique).not.toHaveBeenCalled()
  })
})
