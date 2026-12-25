import type { Prisma } from '@prisma/client'
import type { Account } from 'next-auth'
import { encode } from 'next-auth/jwt'
import type { JWT } from 'next-auth/jwt'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createMockSession } from '@/__tests__/utils/mock-factories'
import prisma from '@/lib/db'

const secret = 'managed-session-fixture'
const channel = { displayName: 'Channel', id: 'channel-owner', name: 'channel' }

interface ChannelOwner {
  Account: { providerAccountId: string; requires_refresh: boolean; scope: string }
  admin: { role: string } | null
  bannedAt: null
  displayName: string
  locale: string
}

const channelAccount = { user: channel, userId: channel.id }

const users: {
  findFirst: (args: Prisma.UserFindFirstArgs) => Promise<ChannelOwner | { id: string } | null>
  findUnique: (args: Prisma.UserFindUniqueArgs) => Promise<{ bannedAt: Date | null } | null>
} = prisma.user
const findUser = vi.spyOn(users, 'findFirst')
const accounts: {
  findFirst: (args: Prisma.AccountFindFirstArgs) => Promise<{ userId: string } | null>
  findUnique: (args: Prisma.AccountFindUniqueArgs) => Promise<{ userId: string } | null>
  update: (args: Prisma.AccountUpdateArgs) => Promise<{ id: string }>
} = prisma.account
const updateAccount = vi.spyOn(accounts, 'update')
const approvals: {
  findFirst: (
    args: Prisma.ApprovedModeratorFindFirstArgs,
  ) => Promise<{ moderatorChannelId: number } | null>
} = prisma.approvedModerator

const claims = (token: Partial<JWT>): JWT => {
  const { data } = createMockSession()
  return { ...data.user, isImpersonating: false, ...token }
}

const loadAuth = async () => {
  const { authOptions } = await import('@/lib/auth')
  return authOptions
}

const signIn = async (provider: 'impersonate' | 'twitch', role: string | null) => {
  findUser.mockResolvedValue({
    Account: { providerAccountId: '123', requires_refresh: false, scope: '' },
    admin: role === null ? null : { role },
    bannedAt: null,
    displayName: channel.displayName,
    locale: 'en',
  })
  const { callbacks } = await loadAuth()
  const account: Account = {
    providerAccountId: '123',
    provider,
    type: provider === 'twitch' ? 'oauth' : 'credentials',
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SAFETY: NextAuth passes a token without our claims on first sign-in.
  const token = { sub: channel.id } as JWT
  return await callbacks?.jwt?.({ account, token, user: channel })
}

const authorizeFrom = async (token: JWT) => {
  const { providers } = await loadAuth()
  const provider = providers.find(({ type }) => type === 'credentials')
  if (provider?.type !== 'credentials') {
    throw new Error('Expected the impersonate provider')
  }
  const cookie = `__Secure-next-auth.session-token=${await encode({ secret, token })}`
  // NextAuth keeps the configured authorize function in options until it handles a request.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SAFETY: CredentialsProvider stores its own configuration there.
  const { authorize } = provider.options as typeof provider
  return await authorize(
    { channelToImpersonate: '456' },
    { body: {}, headers: { cookie }, method: 'POST', query: {} },
  )
}

describe('managing another channel', () => {
  beforeEach(() => {
    vi.stubEnv('NEXTAUTH_SECRET', secret)
    vi.stubEnv('NEXTAUTH_URL', 'https://example.test')
    vi.stubEnv('TWITCH_CLIENT_ID', 'test-client-id')
    vi.stubEnv('TWITCH_CLIENT_SECRET', 'test-client-secret')
    updateAccount.mockResolvedValue({ id: 'account' })
  })

  it.each([
    { owner: 'admin', role: 'admin' },
    { owner: 'regular', role: null },
  ])('gives the manager of an $owner channel the user role', async ({ role }) => {
    await expect(signIn('impersonate', role)).resolves.toMatchObject({
      id: channel.id,
      isImpersonating: true,
      role: 'user',
    })
  })

  it('keeps the role of an admin who signs in with Twitch', async () => {
    await expect(signIn('twitch', 'admin')).resolves.toMatchObject({
      isImpersonating: false,
      role: 'admin',
    })
  })

  it.each([
    { expected: 'user', isImpersonating: true },
    { expected: 'admin', isImpersonating: false },
  ])(
    'renews an admin token as $expected when isImpersonating is $isImpersonating',
    async ({ expected, isImpersonating }) => {
      const { callbacks } = await loadAuth()
      const token = claims({ id: channel.id, isImpersonating, role: 'admin' })

      await expect(
        callbacks?.jwt?.({ account: null, token, user: channel }),
      ).resolves.toMatchObject({ id: channel.id, role: expected })
    },
  )

  it('does not switch channels from a managed session', async () => {
    await expect(authorizeFrom(claims({ id: channel.id, isImpersonating: true }))).rejects.toThrow(
      'ACCESS_DENIED',
    )
    expect(findUser).not.toHaveBeenCalled()
  })

  it.each([
    { manager: 'an admin', admin: { id: 'manager' } },
    { manager: 'an approved moderator', admin: null },
  ])('lets $manager switch from their own session', async ({ admin }) => {
    const [tokens, moderated] = await Promise.all([
      import('@/lib/get-twitch-tokens'),
      import('@/lib/twitch-moderated-channels'),
    ])
    vi.spyOn(tokens, 'getTwitchTokens').mockResolvedValue({
      accessToken: 'token',
      providerAccountId: '789',
    })
    vi.spyOn(moderated, 'getModeratedChannels').mockResolvedValue([
      { image: null, name: 'channel', providerAccountId: '456' },
    ])
    findUser.mockResolvedValue(admin)
    vi.spyOn(users, 'findUnique').mockResolvedValue({ bannedAt: null })
    vi.spyOn(accounts, 'findFirst').mockResolvedValue({ userId: channel.id })
    vi.spyOn(accounts, 'findUnique').mockResolvedValue(channelAccount)
    vi.spyOn(approvals, 'findFirst').mockResolvedValue({ moderatorChannelId: 789 })

    await expect(authorizeFrom(claims({ id: 'manager' }))).resolves.toMatchObject({
      ...channel,
      managerId: 'manager',
    })
  })
})
