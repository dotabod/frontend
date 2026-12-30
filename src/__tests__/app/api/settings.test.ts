import type { Setting, User } from '@prisma/client'
import { Prisma } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'

import { apiRequest } from './api-fixtures'
import { apiSession, getServerSession, subscriptionLookup, subscriptions } from './session-fixture'

const { GET, POST } = await import('@/app/api/settings/route')
const read = async (query: { id?: string; username?: string } = {}) =>
  await GET(apiRequest(`/api/settings?${new URLSearchParams(query)}`))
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
      await read(query)
      expect(getServerSession).not.toHaveBeenCalled()
    },
  )

  it('redacts the OBS password from an unauthenticated public overlay response', async () => {
    getServerSession.mockResolvedValue(null)
    const response = await read({ id: PUBLIC_ID })

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
    await expect(response.json()).resolves.toMatchObject({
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
    const response = await read({ username: 'streamer' })

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toContain('public, s-maxage=30')
    await expect(response.json()).resolves.toStrictEqual({
      name: 'streamer',
      subscription: { status: 'ACTIVE', tier: 'PRO' },
      twitchId: 'twitch-id',
    })
  })

  it('redacts the OBS password when an authenticated user requests a public overlay by id', async () => {
    mockOwner()
    const response = await read({ id: PUBLIC_ID })

    expect(response.status).toBe(200)
    expect(queryRaw).toHaveBeenCalledWith(expect.any(Array), 'obsServerPassword', PUBLIC_ID)
    await expect(response.json()).resolves.toMatchObject({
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
    const response = await read({ id: PUBLIC_ID })
    await expect(response.json()).resolves.toStrictEqual({
      subscription: { status: 'TRIALING', tier: 'PRO', transactionType: 'RECURRING' },
    })
  })

  it('keeps missing overlays private and rejects ambiguous ids', async () => {
    queryRaw.mockResolvedValueOnce([])
    const missing = await read({ id: PUBLIC_ID })
    expect(missing.status).toBe(404)
    expect(missing.headers.get('Cache-Control')).toBe('private, no-store')
    const duplicate = await GET(apiRequest(`/api/settings?id=${PUBLIC_ID}&id=${OWNER_ID}`))
    expect(duplicate.status).toBe(400)
    expect(queryRaw).toHaveBeenCalledOnce()
  })

  it('keeps the OBS password private and available to the owning dashboard session', async () => {
    mockOwner()
    const response = await read()

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
    await expect(response.json()).resolves.toMatchObject({
      settings: createSettingsResult().settings,
    })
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
    const readSettings = async (query: { id?: string; username?: string } = {}) => {
      const user = { ...createSettingsResult(), subscription: [pastDue] }
      findFirst.mockResolvedValue(user)
      queryRaw.mockResolvedValue([user])
      return await read(query)
    }

    it('tells the owner without giving Pro access', async () => {
      mockOwner()
      const response = await readSettings()
      await expect(response.json()).resolves.toMatchObject({
        subscription: { ...pastDue, tier: 'FREE' },
      })
    })

    it('hides it from managers', async () => {
      getServerSession.mockResolvedValue(apiSession({ id: OWNER_ID, isImpersonating: true }))
      const response = await readSettings()
      await expect(response.json()).resolves.toMatchObject({
        subscription: { status: null, tier: 'FREE' },
      })
    })

    it.each([{ id: PUBLIC_ID }, { username: 'streamer' }])('hides it from %o', async (query) => {
      const response = await readSettings(query)
      await expect(response.json()).resolves.toMatchObject({
        subscription: { status: null, tier: 'FREE' },
      })
    })
  })

  it('stores the per-stream WL mode as JSON null', async () => {
    mockOwner()
    const response = await POST(
      apiRequest('/api/settings', {
        body: JSON.stringify({ key: 'wlStatsDays', value: null }),
        method: 'POST',
      }),
    )

    expect(response.status).toBe(200)
    expect(create).toHaveBeenCalledWith({
      data: { key: 'wlStatsDays', userId: OWNER_ID, value: Prisma.JsonNull },
      select: { id: true },
    })
  })
})
