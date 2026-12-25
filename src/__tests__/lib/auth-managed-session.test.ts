import type { Prisma } from '@prisma/client'
import type { Account } from 'next-auth'
import { encode } from 'next-auth/jwt'
import type { JWT } from 'next-auth/jwt'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createMockSession } from '@/__tests__/utils/mock-factories'
import { chatVerifyScopes, defaultScopes } from '@/lib/auth-scopes'
import prisma from '@/lib/db'
import type { getModeratedChannels } from '@/lib/twitch-moderated-channels'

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

const signIn = async (
  provider: 'impersonate' | 'twitch',
  role: string | null,
  { granted, stored = '' }: { granted?: string; stored?: string } = {},
) => {
  findUser.mockResolvedValue({
    Account: { providerAccountId: '123', requires_refresh: false, scope: stored },
    admin: role === null ? null : { role },
    bannedAt: null,
    displayName: channel.displayName,
    locale: 'en',
  })
  const { callbacks } = await loadAuth()
  const account: Account = {
    providerAccountId: '123',
    provider,
    scope: granted,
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

const setUpManager = async (
  moderated: Awaited<ReturnType<typeof getModeratedChannels>>,
  admin: { id: string } | null = null,
) => {
  const [tokens, twitch] = await Promise.all([
    import('@/lib/get-twitch-tokens'),
    import('@/lib/twitch-moderated-channels'),
  ])
  vi.spyOn(tokens, 'getTwitchTokens').mockResolvedValue({
    accessToken: 'token',
    providerAccountId: '789',
    scope: defaultScopes,
  })
  findUser.mockResolvedValue(admin)
  vi.spyOn(users, 'findUnique').mockResolvedValue({ bannedAt: null })
  vi.spyOn(accounts, 'findFirst').mockResolvedValue({ userId: channel.id })
  vi.spyOn(accounts, 'findUnique').mockResolvedValue(channelAccount)
  return {
    approval: vi.spyOn(approvals, 'findFirst').mockResolvedValue({ moderatorChannelId: 789 }),
    lookup: vi.spyOn(twitch, 'getModeratedChannels').mockResolvedValue(moderated),
  }
}
const failedLookup = {
  error: 'Bad Gateway',
  message: 'Failed to get moderated channels',
  signInAgain: false,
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

  it('asks for the moderated channels permission on a normal sign-in', async () => {
    const { providers } = await loadAuth()
    const twitch = providers.find(({ id }) => id === 'twitch')
    expect(twitch?.options).toHaveProperty(
      'authorization.params.scope',
      expect.stringContaining('user:read:moderated_channels'),
    )
  })

  it.each([
    { before: 'an older sign-in', stored: 'openid user:read:email chat:read chat:edit' },
    { before: 'a chat-only sign-in', stored: chatVerifyScopes },
  ])('saves the new permissions over $before', async ({ stored }) => {
    await signIn('twitch', null, { granted: defaultScopes, stored })

    expect(updateAccount).toHaveBeenCalledOnce()
    expect(updateAccount.mock.lastCall?.[0].data).toMatchObject({
      requires_refresh: false,
      scope: defaultScopes,
    })
  })

  it('keeps the saved permissions through a chat-only sign-in', async () => {
    await expect(
      signIn('twitch', null, { granted: chatVerifyScopes, stored: defaultScopes }),
    ).resolves.toMatchObject({ role: 'user', scope: defaultScopes })
    expect(updateAccount).not.toHaveBeenCalled()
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
      scope: defaultScopes,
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

  describe('when the manager must still moderate the channel on Twitch', () => {
    it('refuses an approved moderator when the lookup fails', async () => {
      const { approval } = await setUpManager(failedLookup)
      await expect(authorizeFrom(claims({ id: 'manager' }))).rejects.toThrow(
        'MODERATOR_CHECK_FAILED',
      )
      expect(approval).not.toHaveBeenCalled()
    })

    it('refuses a moderator that Twitch no longer lists', async () => {
      await setUpManager([])
      await expect(authorizeFrom(claims({ id: 'manager' }))).rejects.toThrow(
        'MODERATOR_ACCESS_DENIED',
      )
    })

    it('never needs the lookup for an admin', async () => {
      const { lookup } = await setUpManager(failedLookup, { id: 'manager' })
      await expect(authorizeFrom(claims({ id: 'manager' }))).resolves.toMatchObject({
        ...channel,
        managerId: 'manager',
      })
      expect(lookup).not.toHaveBeenCalled()
    })
  })
})
