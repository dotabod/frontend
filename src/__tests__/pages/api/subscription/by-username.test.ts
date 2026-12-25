import type { User } from '@prisma/client'
import { describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'
import handler from '@/pages/api/subscription/by-username'
import { SUBSCRIPTION_TIERS } from '@/utils/subscription'

import { createApiMocks } from '../api-fixtures'

const subscriptions = await import('@/utils/subscription')
const subscriptionLookup = await import('@/lib/server/get-subscription')

describe('subscription/by-username API', () => {
  const users: { findFirst: () => Promise<Pick<User, 'id'> | null> } = prisma.user
  const findFirst = vi.spyOn(users, 'findFirst')
  const getSubscription = vi.spyOn(subscriptionLookup, 'getSubscription')
  const isInGracePeriod = vi.spyOn(subscriptions, 'isInGracePeriod')

  it('returns 400 when username is missing', async () => {
    const { req, res } = createApiMocks({
      method: 'GET',
      query: {},
    })

    await handler(req, res)

    expect(res.statusCode).toBe(400)
    expect(res._getJSONData()).toStrictEqual({ error: 'Username is required' })
  })

  it('returns 404 when user is not found', async () => {
    const { req, res } = createApiMocks({
      method: 'GET',
      query: {
        username: 'nonexistentuser',
      },
    })

    findFirst.mockResolvedValueOnce(null)

    await handler(req, res)

    expect(findFirst).toHaveBeenCalledWith({
      select: {
        id: true,
      },
      where: {
        name: 'nonexistentuser',
      },
    })
    expect(res.statusCode).toBe(404)
    expect(res._getJSONData()).toStrictEqual({ error: 'User not found' })
  })

  it('returns FREE tier when user has no subscription', async () => {
    const { req, res } = createApiMocks({
      method: 'GET',
      query: {
        username: 'testuser',
      },
    })

    findFirst.mockResolvedValueOnce({ id: 'user-123' })

    getSubscription.mockResolvedValueOnce(null)

    isInGracePeriod.mockReturnValueOnce(false)

    await handler(req, res)

    expect(getSubscription).toHaveBeenCalledWith('user-123')
    expect(isInGracePeriod).toHaveBeenCalledOnce()
    expect(res.statusCode).toBe(200)
    expect(res._getJSONData()).toStrictEqual({
      inGracePeriod: false,
      isGracePeriodPro: false,
      isLifetime: false,
      isPro: false,
      status: null,
      tier: SUBSCRIPTION_TIERS.FREE,
    })
  })

  it('returns PRO tier for active subscription', async () => {
    const { req, res } = createApiMocks({
      method: 'GET',
      query: {
        username: 'prouser',
      },
    })

    findFirst.mockResolvedValueOnce({ id: 'user-456' })

    getSubscription.mockResolvedValueOnce({
      cancelAtPeriodEnd: false,
      createdAt: new Date(),
      currentPeriodEnd: null,
      giftDetails: null,
      id: 'sub_123',
      isGift: false,
      metadata: {},
      status: 'ACTIVE',
      stripeCustomerId: null,
      stripePriceId: null,
      stripeSubscriptionId: 'sub_123',
      tier: SUBSCRIPTION_TIERS.PRO,
      transactionType: 'RECURRING',
    })

    isInGracePeriod.mockReturnValueOnce(false)

    await handler(req, res)

    expect(getSubscription).toHaveBeenCalledWith('user-456')
    expect(res.statusCode).toBe(200)
    expect(res._getJSONData()).toStrictEqual({
      inGracePeriod: false,
      isGracePeriodPro: false,
      isLifetime: false,
      isPro: true,
      status: 'ACTIVE',
      tier: SUBSCRIPTION_TIERS.PRO,
    })
  })

  it('returns PRO tier for lifetime subscription', async () => {
    const { req, res } = createApiMocks({
      method: 'GET',
      query: {
        username: 'lifetimeuser',
      },
    })

    findFirst.mockResolvedValueOnce({ id: 'user-789' })

    getSubscription.mockResolvedValueOnce({
      cancelAtPeriodEnd: false,
      createdAt: new Date(),
      currentPeriodEnd: null,
      giftDetails: null,
      id: 'sub-123',
      isGift: false,
      metadata: {},
      status: 'ACTIVE',
      stripeCustomerId: null,
      stripePriceId: null,
      stripeSubscriptionId: null,
      tier: SUBSCRIPTION_TIERS.PRO,
      transactionType: 'LIFETIME',
    })

    isInGracePeriod.mockReturnValueOnce(false)

    await handler(req, res)

    expect(getSubscription).toHaveBeenCalledWith('user-789')
    expect(res.statusCode).toBe(200)
    expect(res._getJSONData()).toStrictEqual({
      inGracePeriod: false,
      isGracePeriodPro: false,
      isLifetime: true,
      isPro: true,
      status: 'ACTIVE',
      tier: SUBSCRIPTION_TIERS.PRO,
    })
  })

  it('returns PRO tier for gift subscription', async () => {
    const { req, res } = createApiMocks({
      method: 'GET',
      query: {
        username: 'giftuser',
      },
    })

    findFirst.mockResolvedValueOnce({ id: 'user-101' })
    getSubscription.mockResolvedValueOnce({
      cancelAtPeriodEnd: false,
      createdAt: new Date(),
      currentPeriodEnd: null,
      giftDetails: {
        giftMessage: null,
        giftQuantity: 1,
        giftType: 'subscription',
        senderName: 'user-999',
      },
      id: 'sub_123',
      isGift: false,
      metadata: {},
      status: 'ACTIVE',
      stripeCustomerId: null,
      stripePriceId: null,
      stripeSubscriptionId: null,
      tier: SUBSCRIPTION_TIERS.PRO,
      transactionType: 'RECURRING',
    })

    isInGracePeriod.mockReturnValueOnce(false)

    await handler(req, res)

    expect(getSubscription).toHaveBeenCalledWith('user-101')
    expect(res.statusCode).toBe(200)
    expect(res._getJSONData()).toStrictEqual({
      inGracePeriod: false,
      isGracePeriodPro: false,
      isLifetime: false,
      isPro: true,
      status: 'ACTIVE',
      tier: SUBSCRIPTION_TIERS.PRO,
    })
  })

  it('returns grace period PRO tier when in grace period without paid plan', async () => {
    const { req, res } = createApiMocks({
      method: 'GET',
      query: {
        username: 'graceuser',
      },
    })

    findFirst.mockResolvedValueOnce({ id: 'user-202' })
    getSubscription.mockResolvedValueOnce({
      cancelAtPeriodEnd: false,
      createdAt: new Date(),
      currentPeriodEnd: null,
      giftDetails: null,
      id: 'subscription-123',
      isGift: false,
      metadata: {},
      status: null,
      stripeCustomerId: null,
      stripePriceId: null,
      stripeSubscriptionId: null,
      tier: SUBSCRIPTION_TIERS.FREE,
      transactionType: 'RECURRING' as const,
    })

    isInGracePeriod.mockReturnValueOnce(true)

    await handler(req, res)

    expect(getSubscription).toHaveBeenCalledWith('user-202')
    expect(res.statusCode).toBe(200)
    expect(res._getJSONData()).toStrictEqual({
      inGracePeriod: true,
      isGracePeriodPro: true,
      isLifetime: false,
      isPro: false,
      status: null,
      tier: SUBSCRIPTION_TIERS.FREE,
    })
  })

  it('handles server errors', async () => {
    const { req, res } = createApiMocks({
      method: 'GET',
      query: {
        username: 'erroruser',
      },
    })

    findFirst.mockRejectedValueOnce(new Error('Database error'))

    await handler(req, res)

    expect(res.statusCode).toBe(500)
    expect(res._getJSONData()).toStrictEqual({ error: 'Internal Server Error' })
  })
})
