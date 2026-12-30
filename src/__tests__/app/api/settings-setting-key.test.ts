import type { Setting, User } from '@prisma/client'
import { Prisma } from '@prisma/client'
import type { Session } from 'next-auth'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'
import { whatsNew } from '@/lib/whats-new'

import { apiRequest, routeContext } from './api-fixtures'
import { apiSession, getServerSession, subscriptionLookup, subscriptions } from './session-fixture'

const { GET, PATCH } = await import('@/app/api/settings/[setting-key]/route')
const USER_ID = 'user-id'

const FOLLOW_MASTER_KEYS = whatsNew
  .filter((entry) => entry.followsNewFeatureMaster === true)
  .map((entry) => entry.settingKey)
  .filter((key) => key !== undefined)

const mockSession = (overrides?: Partial<Session['user']>) => {
  getServerSession.mockResolvedValue(apiSession({ id: USER_ID, ...overrides }))
}

const patchRequest = async (settingKey: string, value: Setting['value']) =>
  await PATCH(
    // The dashboard sends a raw body without a Content-Type header.
    apiRequest(`/api/settings/${settingKey}`, { body: JSON.stringify({ value }), method: 'PATCH' }),
    routeContext({ 'setting-key': settingKey }),
  )

describe('settings/[setting-key] API', () => {
  const settings: {
    findMany: () => Promise<Pick<Setting, 'key'>[]>
    findFirst: () => Promise<Pick<Setting, 'key' | 'userId' | 'id' | 'value'> | null>
    create: (args: Prisma.SettingCreateArgs) => Promise<Partial<Setting>>
    upsert: (args: Prisma.SettingUpsertArgs) => Promise<Partial<Setting>>
  } = prisma.setting
  const users: { update: (args: Prisma.UserUpdateArgs) => Promise<Partial<User>> } = prisma.user
  const upsert = vi.spyOn(settings, 'upsert')
  const findMany = vi.spyOn(settings, 'findMany')
  const findFirst = vi.spyOn(settings, 'findFirst')
  const create = vi.spyOn(settings, 'create')
  const updateUser = vi.spyOn(users, 'update')
  const transaction = vi.spyOn(prisma, '$transaction')
  const canAccessFeature = vi.spyOn(subscriptions, 'canAccessFeature')
  const getSubscription = vi.spyOn(subscriptionLookup, 'getSubscription')
  const timestamp: unknown = expect.any(Date)

  beforeEach(() => {
    canAccessFeature.mockReturnValue({ hasAccess: true, requiredTier: 'FREE' })
    getSubscription.mockResolvedValue(null)
    upsert.mockResolvedValue({})
    findMany.mockResolvedValue([])
    create.mockResolvedValue({})
    updateUser.mockResolvedValue({})
    transaction.mockResolvedValue([])
  })

  describe('PATCH', () => {
    it('returns 422 for an invalid setting key', async () => {
      mockSession()
      const response = await patchRequest('not-a-real-key', true)

      expect(response.status).toBe(422)
      expect(upsert).not.toHaveBeenCalled()
    })

    it('returns 500 when there is no session user id', async () => {
      // Let authentication pass, then simulate a missing session in the inner handler.
      getServerSession.mockResolvedValueOnce(apiSession()).mockResolvedValue(null)
      const response = await patchRequest('aegis', true)

      expect(response.status).toBe(500)
      expect(upsert).not.toHaveBeenCalled()
    })

    it('returns 403 for obsServerPassword while impersonating', async () => {
      mockSession({ isImpersonating: true })
      const response = await patchRequest('obsServerPassword', 'secret')

      expect(response.status).toBe(403)
      expect(upsert).not.toHaveBeenCalled()
    })

    it('returns 422 with zod issues when the value fails validation', async () => {
      mockSession()
      const response = await patchRequest('aegis', 'not-a-boolean')

      expect(response.status).toBe(422)
      expect(upsert).not.toHaveBeenCalled()
    })

    it('updates user.mmr directly instead of writing a Setting row', async () => {
      mockSession()
      const response = await patchRequest('mmr', 1234)

      expect(response.status).toBe(200)
      expect(updateUser).toHaveBeenCalledWith({
        data: { mmr: 1234, updatedAt: timestamp },
        where: { id: USER_ID },
      })
      expect(upsert).not.toHaveBeenCalled()
    })

    it('upserts a plain setting from the dynamic route parameter and returns 200', async () => {
      mockSession()
      const response = await patchRequest('aegis', true)

      expect(response.status).toBe(200)
      expect(upsert).toHaveBeenCalledWith({
        create: { key: 'aegis', updatedAt: timestamp, userId: USER_ID, value: true },
        update: { updatedAt: timestamp, value: true },
        where: { key_userId: { key: 'aegis', userId: USER_ID } },
      })
      // Only autoOptInNewFeatures=false triggers the freeze logic.
      expect(findMany).not.toHaveBeenCalled()
    })

    it.each([true, false])('persists discardZeroBets=%s for the signed-in user', async (value) => {
      mockSession()
      const response = await patchRequest('discardZeroBets', value)

      expect(response.status).toBe(200)
      const { calls } = upsert.mock
      expect(calls).toHaveLength(1)
      const [[args]] = calls
      expect(args).toMatchObject({
        create: { key: 'discardZeroBets', userId: USER_ID, value },
        update: { value },
        where: { key_userId: { key: 'discardZeroBets', userId: USER_ID } },
      })
      expect(args.create.updatedAt).toBeInstanceOf(Date)
      expect(args.update.updatedAt).toBeInstanceOf(Date)
    })

    it('does not save discardZeroBets when subscription access is denied', async () => {
      mockSession()
      canAccessFeature.mockReturnValue({ hasAccess: false, requiredTier: 'PRO' })
      const response = await patchRequest('discardZeroBets', true)

      expect(response.status).toBe(422)
      const { calls } = upsert.mock
      expect(calls).toStrictEqual([])
    })

    it('accepts a WL stats window from 1 to 365 days', async () => {
      mockSession()
      const response = await patchRequest('wlStatsDays', 30)

      expect(response.status).toBe(200)
      expect(upsert).toHaveBeenCalledWith({
        create: { key: 'wlStatsDays', updatedAt: timestamp, userId: USER_ID, value: 30 },
        update: { updatedAt: timestamp, value: 30 },
        where: { key_userId: { key: 'wlStatsDays', userId: USER_ID } },
      })
    })

    it('accepts null to keep WL stats scoped to this stream', async () => {
      mockSession()
      const response = await patchRequest('wlStatsDays', null)

      expect(response.status).toBe(200)
      expect(upsert).toHaveBeenCalledWith({
        create: {
          key: 'wlStatsDays',
          updatedAt: timestamp,
          userId: USER_ID,
          value: Prisma.JsonNull,
        },
        update: { updatedAt: timestamp, value: Prisma.JsonNull },
        where: { key_userId: { key: 'wlStatsDays', userId: USER_ID } },
      })
    })

    it('rejects a WL stats window longer than 365 days', async () => {
      mockSession()
      const response = await patchRequest('wlStatsDays', 366)

      expect(response.status).toBe(422)
      expect(upsert).not.toHaveBeenCalled()
    })

    it('accepts an ISO date for the WL challenge start', async () => {
      mockSession()
      const response = await patchRequest('wlStatsStartDate', '2026-08-21')

      expect(response.status).toBe(200)
      expect(upsert).toHaveBeenCalledWith({
        create: {
          key: 'wlStatsStartDate',
          updatedAt: timestamp,
          userId: USER_ID,
          value: '2026-08-21',
        },
        update: { updatedAt: timestamp, value: '2026-08-21' },
        where: { key_userId: { key: 'wlStatsStartDate', userId: USER_ID } },
      })
    })

    it('rejects an invalid WL challenge start date', async () => {
      mockSession()
      const response = await patchRequest('wlStatsStartDate', '2026-02-30')

      expect(response.status).toBe(422)
      expect(upsert).not.toHaveBeenCalled()
    })

    describe('freeze-on-disable for autoOptInNewFeatures', () => {
      it('does not touch follow-master features when the master is turned on', async () => {
        mockSession()
        const response = await patchRequest('autoOptInNewFeatures', true)

        expect(response.status).toBe(200)
        expect(findMany).not.toHaveBeenCalled()
        expect(create).not.toHaveBeenCalled()
        expect(transaction).not.toHaveBeenCalled()
      })

      it('freezes every follow-master feature to true when none have an explicit value yet', async () => {
        mockSession()
        findMany.mockResolvedValue([])
        const response = await patchRequest('autoOptInNewFeatures', false)

        expect(response.status).toBe(200)
        expect(findMany).toHaveBeenCalledWith({
          select: { key: true },
          where: { key: { in: FOLLOW_MASTER_KEYS }, userId: USER_ID },
        })
        for (const key of FOLLOW_MASTER_KEYS) {
          expect(create).toHaveBeenCalledWith({
            data: { key, userId: USER_ID, value: true },
          })
        }
        expect(create).toHaveBeenCalledTimes(FOLLOW_MASTER_KEYS.length)
        expect(transaction).toHaveBeenCalledOnce()
      })

      it('does not overwrite a feature the streamer already set explicitly', async () => {
        mockSession()
        const [alreadySetKey, ...rest] = FOLLOW_MASTER_KEYS
        findMany.mockResolvedValue([{ key: alreadySetKey }])
        await patchRequest('autoOptInNewFeatures', false)

        expect(create).not.toHaveBeenCalledWith({
          data: { key: alreadySetKey, userId: USER_ID, value: true },
        })
        for (const key of rest) {
          expect(create).toHaveBeenCalledWith({
            data: { key, userId: USER_ID, value: true },
          })
        }
        expect(create).toHaveBeenCalledTimes(rest.length)
      })

      it('skips the transaction entirely when every feature already has an explicit value', async () => {
        mockSession()
        findMany.mockResolvedValue(FOLLOW_MASTER_KEYS.map((key) => ({ key })))
        const response = await patchRequest('autoOptInNewFeatures', false)

        expect(response.status).toBe(200)
        expect(create).not.toHaveBeenCalled()
        expect(transaction).not.toHaveBeenCalled()
      })
    })
  })

  describe('GET', () => {
    it('returns the setting for the current user', async () => {
      mockSession()
      findFirst.mockResolvedValue({
        id: 'setting-id',
        key: 'aegis',
        userId: USER_ID,
        value: true,
      })

      const response = await GET(
        apiRequest('/api/settings/aegis?settingKey=aegis'),
        routeContext({}),
      )

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toMatchObject({ key: 'aegis', value: true })
    })

    it('redacts obsServerPassword while impersonating', async () => {
      mockSession({ isImpersonating: true })
      findFirst.mockResolvedValue({
        id: 'setting-id',
        key: 'obsServerPassword',
        userId: USER_ID,
        value: 'super-secret',
      })

      const response = await GET(
        apiRequest('/api/settings/obsServerPassword?settingKey=obsServerPassword'),
        routeContext({}),
      )

      await expect(response.json()).resolves.toMatchObject({ value: '' })
    })
  })
})
