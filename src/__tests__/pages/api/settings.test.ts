import { Prisma } from '@prisma/client'
import type { NextApiHandler, NextApiRequest, NextApiResponse } from 'next'
import { createMocks } from 'node-mocks-http'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createMockSession } from '@/__tests__/utils/mock-factories'
import { getServerSession } from '@/lib/api/get-server-session'
import prisma from '@/lib/db'
import handler from '@/pages/api/settings'
import { isSubscriptionActive } from '@/utils/subscription'

vi.mock('@/lib/auth', () => ({
  authOptions: {},
}))

vi.mock('@/lib/db', () => ({
  default: {
    setting: {
      create: vi.fn(),
    },
    user: {
      findFirst: vi.fn(),
    },
  },
}))

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
}))

vi.mock('@/lib/api-middlewares/with-methods', () => ({
  withMethods: (_methods: string[], handler: NextApiHandler) => handler,
}))

vi.mock('@/lib/api/get-server-session', () => ({
  getServerSession: vi.fn(),
}))

vi.mock('@/utils/subscription', () => ({
  FEATURE_TIERS: {},
  GRACE_PERIOD_END: new Date('2026-01-01T00:00:00.000Z'),
  SUBSCRIPTION_TIERS: {
    FREE: 'FREE',
    PRO: 'PRO',
  },
  canAccessFeature: vi.fn(() => ({ hasAccess: true, requiredTier: 'FREE' })),
  getSubscription: vi.fn(),
  isInGracePeriod: vi.fn(() => false),
  isSubscriptionActive: vi.fn(() => false),
}))

const OWNER_ID = 'owner-id'
const PUBLIC_ID = 'public-id'

const createSettingsResult = function createSettingsResult() {
  return {
    Account: [{ providerAccountId: 'twitch-id' }],
    SteamAccount: [],
    beta_tester: false,
    locale: 'ru-RU',
    mmr: 1234,
    settings: [
      { key: 'obsServerPassword', value: 'super-secret' },
      { key: 'aegis', value: true },
    ],
    steam32Id: null,
    stream_online: true,
    subscription: [],
  }
}

const queryRaw = vi.fn<() => Promise<object[]>>()
const mockOwner = () => {
  const session = createMockSession().data
  vi.mocked(getServerSession).mockResolvedValue({
    ...session,
    user: { ...session.user, id: OWNER_ID },
  })
}

describe('settings API', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(prisma.user.findFirst).mockResolvedValue(createSettingsResult() as never)
    vi.mocked(prisma.setting.create).mockResolvedValue({ id: 'setting-id' } as never)
    Object.assign(prisma, { $queryRaw: queryRaw })
    queryRaw.mockResolvedValue([
      { ...createSettingsResult(), settings: [{ key: 'aegis', value: true }] },
    ])
  })

  it.each([{ id: PUBLIC_ID }, { username: 'streamer' }])(
    'skips session work on public GET %o',
    async (query) => {
      const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: 'GET', query })
      await handler(req, res)
      expect(getServerSession).not.toHaveBeenCalled()
    },
  )

  it('redacts the OBS password from an unauthenticated public overlay response', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null)
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: 'GET',
      query: { id: PUBLIC_ID },
    })

    await handler(req, res)

    expect(res.statusCode).toBe(200)
    expect(res.getHeader('Cache-Control')).toBe('private, no-store')
    expect(res._getJSONData()).toMatchObject({
      locale: 'ru-RU',
      settings: [{ key: 'aegis', value: true }],
    })
    expect(queryRaw).toHaveBeenCalledWith(expect.any(Array), 'obsServerPassword', PUBLIC_ID)
  })

  it('returns the Twitch channel id and public subscription fields for the profile', async () => {
    vi.mocked(isSubscriptionActive).mockReturnValueOnce(true)
    vi.mocked(getServerSession).mockResolvedValue(null)
    const user = {
      Account: { providerAccountId: 'twitch-id' },
      name: 'streamer',
      subscription: [
        {
          metadata: { private: true },
          status: 'ACTIVE',
          stripeSubscriptionId: 'private',
          tier: 'PRO',
        },
      ],
    }
    // The selected relation shape differs from Prisma's default full user record.
    const users: { findFirst: () => Promise<{ name: string } | null> } = prisma.user
    vi.mocked(users.findFirst).mockResolvedValue(user)
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: 'GET',
      query: { username: 'streamer' },
    })
    await handler(req, res)

    expect(res.statusCode).toBe(200)
    expect(res.getHeader('Cache-Control')).toContain('public, s-maxage=30')
    expect(res._getJSONData()).toStrictEqual({
      name: 'streamer',
      subscription: { status: 'ACTIVE', tier: 'PRO' },
      twitchId: 'twitch-id',
    })
  })

  it('redacts the OBS password when an authenticated user requests a public overlay by id', async () => {
    mockOwner()
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: 'GET',
      query: { id: PUBLIC_ID },
    })

    await handler(req, res)

    expect(res.statusCode).toBe(200)
    expect(queryRaw).toHaveBeenCalledWith(expect.any(Array), 'obsServerPassword', PUBLIC_ID)
    expect(res._getJSONData()).toMatchObject({
      locale: 'ru-RU',
      settings: [{ key: 'aegis', value: true }],
    })
  })

  it('returns overlay entitlements without exposing billing or gift details', async () => {
    vi.mocked(isSubscriptionActive).mockReturnValueOnce(true)
    queryRaw.mockResolvedValueOnce([
      {
        subscription: [
          {
            status: 'ACTIVE',
            stripeSubscriptionId: null,
            tier: 'PRO',
            transactionType: 'LIFETIME',
          },
          {
            status: 'TRIALING',
            stripeSubscriptionId: 'private',
            tier: 'PRO',
            transactionType: 'RECURRING',
          },
        ],
      },
    ])
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: 'GET',
      query: { id: PUBLIC_ID },
    })
    await handler(req, res)
    expect(res._getJSONData()).toStrictEqual({
      subscription: { status: 'TRIALING', tier: 'PRO', transactionType: 'RECURRING' },
    })
  })

  it('keeps missing overlays private and rejects ambiguous ids', async () => {
    queryRaw.mockResolvedValueOnce([])
    const missing = createMocks<NextApiRequest, NextApiResponse>({
      method: 'GET',
      query: { id: PUBLIC_ID },
    })
    await handler(missing.req, missing.res)
    expect(missing.res.statusCode).toBe(404)
    expect(missing.res.getHeader('Cache-Control')).toBe('private, no-store')
    const duplicate = createMocks<NextApiRequest, NextApiResponse>({
      method: 'GET',
      query: { id: [PUBLIC_ID, OWNER_ID] },
    })
    await handler(duplicate.req, duplicate.res)
    expect(duplicate.res.statusCode).toBe(400)
    expect(queryRaw).toHaveBeenCalledOnce()
  })

  it('keeps the OBS password private and available to the owning dashboard session', async () => {
    mockOwner()
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: 'GET' })

    await handler(req, res)

    expect(res.statusCode).toBe(200)
    expect(res.getHeader('Cache-Control')).toBe('private, no-store')
    expect(res._getJSONData()).toMatchObject({ settings: createSettingsResult().settings })
  })

  it('stores the per-stream WL mode as JSON null', async () => {
    mockOwner()
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      body: JSON.stringify({ key: 'wlStatsDays', value: null }) as never,
      method: 'POST',
    })

    await handler(req, res)

    expect(res.statusCode).toBe(200)
    expect(prisma.setting.create).toHaveBeenCalledWith({
      data: { key: 'wlStatsDays', userId: OWNER_ID, value: Prisma.JsonNull },
      select: { id: true },
    })
  })
})
