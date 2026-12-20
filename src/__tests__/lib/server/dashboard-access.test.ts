import type { Prisma, User } from '@prisma/client'
import type { GetServerSidePropsContext } from 'next'
import { encode } from 'next-auth/jwt'
import { createMocks } from 'node-mocks-http'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createMockSession } from '@/__tests__/utils/mock-factories'
import prisma from '@/lib/db'

const secret = 'dashboard-access-fixture'

const dashboardRequest = async (id?: string) => {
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
      token: { ...data.user, id, role: 'user' },
    })
  }
  return await requireDashboardAccess()({ query: {}, req, res, resolvedUrl: '/dashboard' })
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

  it('passes through when bannedAt is null', async () => {
    findUnique.mockResolvedValue({ bannedAt: null })

    const result = await dashboardRequest('user-ok')

    expect(result).toStrictEqual({ props: {} })
    expect(findUnique).toHaveBeenCalledExactlyOnceWith({
      select: { bannedAt: true },
      where: { id: 'user-ok' },
    })
  })

  it('redirects to /login when there is no session (skips ban check entirely)', async () => {
    const result = await dashboardRequest()

    expect(result).toStrictEqual({ redirect: { destination: '/login', permanent: false } })
    expect(findUnique).not.toHaveBeenCalled()
  })
})
