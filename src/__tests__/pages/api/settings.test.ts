import type { Setting, User } from '@prisma/client'
import { Prisma } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'

import { createApiMocks } from './api-fixtures'
import { apiSession, getServerSession, subscriptionLookup, subscriptions } from './session-fixture'

const { default: handler } = await import('@/pages/api/settings')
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

const mockOwner = () => {
  getServerSession.mockResolvedValue(apiSession({ id: OWNER_ID }))
}

describe('settings API', () => {
  const users: { findFirst: () => Promise<Partial<User> | null> } = prisma.user
  const settings: { create: (args: Prisma.SettingCreateArgs) => Promise<Pick<Setting, 'id'>> } =
    prisma.setting
  const findFirst = vi.spyOn(users, 'findFirst')
  const create = vi.spyOn(settings, 'create')
  const isSubscriptionActive = vi.spyOn(subscriptions, 'isSubscriptionActive')
  const queryRaw = vi.spyOn(prisma, '$queryRaw')

  beforeEach(() => {
    vi.spyOn(subscriptions, 'isInGracePeriod').mockReturnValue(false)
    vi.spyOn(subscriptionLookup, 'getSubscription').mockResolvedValue(null)
    vi.spyOn(subscriptions, 'canAccessFeature').mockReturnValue({
      hasAccess: true,
      requiredTier: 'FREE',
    })
    isSubscriptionActive.mockReturnValue(false)
    getServerSession.mockResolvedValue(null)
    findFirst.mockResolvedValue(createSettingsResult())
    create.mockResolvedValue({ id: 'setting-id' })
    queryRaw.mockResolvedValue([
      { ...createSettingsResult(), settings: [{ key: 'aegis', value: true }] },
    ])
  })

  it.each([{ id: PUBLIC_ID }, { username: 'streamer' }])(
    'skips session work on public GET %o',
    async (query) => {
      const { req, res } = createApiMocks({ method: 'GET', query })
      await handler(req, res)
      expect(getServerSession).not.toHaveBeenCalled()
    },
  )

  it('redacts the OBS password from an unauthenticated public overlay response', async () => {
    getServerSession.mockResolvedValue(null)
    const { req, res } = createApiMocks({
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
    isSubscriptionActive.mockReturnValueOnce(true)
    getServerSession.mockResolvedValue(null)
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
    findFirst.mockResolvedValue(user)
    const { req, res } = createApiMocks({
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
    const { req, res } = createApiMocks({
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
    isSubscriptionActive.mockReturnValueOnce(true)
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
    const { req, res } = createApiMocks({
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
    const missing = createApiMocks({
      method: 'GET',
      query: { id: PUBLIC_ID },
    })
    await handler(missing.req, missing.res)
    expect(missing.res.statusCode).toBe(404)
    expect(missing.res.getHeader('Cache-Control')).toBe('private, no-store')
    const duplicate = createApiMocks({
      method: 'GET',
      query: { id: [PUBLIC_ID, OWNER_ID] },
    })
    await handler(duplicate.req, duplicate.res)
    expect(duplicate.res.statusCode).toBe(400)
    expect(queryRaw).toHaveBeenCalledOnce()
  })

  it('keeps the OBS password private and available to the owning dashboard session', async () => {
    mockOwner()
    const { req, res } = createApiMocks({ method: 'GET' })

    await handler(req, res)

    expect(res.statusCode).toBe(200)
    expect(res.getHeader('Cache-Control')).toBe('private, no-store')
    expect(res._getJSONData()).toMatchObject({ settings: createSettingsResult().settings })
  })

  describe('with a failed renewal', () => {
    const pastDue = {
      status: 'PAST_DUE',
      stripeCustomerId: 'cus_test',
      stripePriceId: 'price_monthly',
      stripeSubscriptionId: 'sub_test',
      tier: 'PRO',
      transactionType: 'RECURRING',
    }
    const readSettings = async (query = {}) => {
      const user = { ...createSettingsResult(), subscription: [pastDue] }
      findFirst.mockResolvedValue(user)
      queryRaw.mockResolvedValue([user])
      const { req, res } = createApiMocks({ method: 'GET', query })
      await handler(req, res)
      return res._getJSONData()
    }

    it('tells the owner without giving Pro access', async () => {
      mockOwner()
      await expect(readSettings()).resolves.toMatchObject({
        subscription: { ...pastDue, tier: 'FREE' },
      })
    })

    it('hides it from managers', async () => {
      getServerSession.mockResolvedValue(apiSession({ id: OWNER_ID, isImpersonating: true }))
      await expect(readSettings()).resolves.toMatchObject({
        subscription: { status: null, tier: 'FREE' },
      })
    })

    it.each([{ id: PUBLIC_ID }, { username: 'streamer' }])('hides it from %o', async (query) => {
      await expect(readSettings(query)).resolves.toMatchObject({
        subscription: { status: null, tier: 'FREE' },
      })
    })
  })

  it('stores the per-stream WL mode as JSON null', async () => {
    mockOwner()
    const { req, res } = createApiMocks({ method: 'POST' })
    req.body = JSON.stringify({ key: 'wlStatsDays', value: null })

    await handler(req, res)

    expect(res.statusCode).toBe(200)
    expect(create).toHaveBeenCalledWith({
      data: { key: 'wlStatsDays', userId: OWNER_ID, value: Prisma.JsonNull },
      select: { id: true },
    })
  })
})
