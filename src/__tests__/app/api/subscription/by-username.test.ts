import type { User } from '@prisma/client'
import { describe, expect, it, vi } from 'vitest'

import { GET } from '@/app/api/subscription/by-username/route'
import prisma from '@/lib/db'
import { SUBSCRIPTION_TIERS } from '@/utils/subscription'

import { apiRequest } from '../api-fixtures'

const subscriptions = await import('@/utils/subscription')
const subscriptionLookup = await import('@/lib/server/get-subscription')

describe('subscription/by-username API', () => {
  const users: { findFirst: () => Promise<Pick<User, 'id'> | null> } = prisma.user
  const findFirst = vi.spyOn(users, 'findFirst')
  const getSubscription = vi.spyOn(subscriptionLookup, 'getSubscription')
  const isInGracePeriod = vi.spyOn(subscriptions, 'isInGracePeriod')

  it('returns 400 when username is missing', async () => {
    const request = apiRequest('/api/subscription/by-username')

    const response = await GET(request)

    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toStrictEqual({ error: 'Username is required' })
  })

  it('returns 404 when user is not found', async () => {
    const request = apiRequest('/api/subscription/by-username?username=nonexistentuser')

    findFirst.mockResolvedValueOnce(null)

    const response = await GET(request)

    expect(findFirst).toHaveBeenCalledWith({
      select: {
        id: true,
      },
      where: {
        bannedAt: null,
        name: 'nonexistentuser',
      },
    })
    expect(response.status).toBe(404)
    await expect(response.json()).resolves.toStrictEqual({ error: 'User not found' })
  })

  it('returns FREE tier when user has no subscription', async () => {
    const request = apiRequest('/api/subscription/by-username?username=testuser')

    findFirst.mockResolvedValueOnce({ id: 'user-123' })

    getSubscription.mockResolvedValueOnce(null)

    isInGracePeriod.mockReturnValueOnce(false)

    const response = await GET(request)

    expect(getSubscription).toHaveBeenCalledWith('user-123')
    expect(isInGracePeriod).toHaveBeenCalledOnce()
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toStrictEqual({
      inGracePeriod: false,
      isGracePeriodPro: false,
      isLifetime: false,
      isPro: false,
      status: null,
      tier: SUBSCRIPTION_TIERS.FREE,
    })
  })

  it('returns PRO tier for active subscription', async () => {
    const request = apiRequest('/api/subscription/by-username?username=prouser')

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

    const response = await GET(request)

    expect(getSubscription).toHaveBeenCalledWith('user-456')
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toStrictEqual({
      inGracePeriod: false,
      isGracePeriodPro: false,
      isLifetime: false,
      isPro: true,
      status: 'ACTIVE',
      tier: SUBSCRIPTION_TIERS.PRO,
    })
  })

  it('returns PRO tier for lifetime subscription', async () => {
    const request = apiRequest('/api/subscription/by-username?username=lifetimeuser')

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

    const response = await GET(request)

    expect(getSubscription).toHaveBeenCalledWith('user-789')
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toStrictEqual({
      inGracePeriod: false,
      isGracePeriodPro: false,
      isLifetime: true,
      isPro: true,
      status: 'ACTIVE',
      tier: SUBSCRIPTION_TIERS.PRO,
    })
  })

  it('returns PRO tier for gift subscription', async () => {
    const request = apiRequest('/api/subscription/by-username?username=giftuser')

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

    const response = await GET(request)

    expect(getSubscription).toHaveBeenCalledWith('user-101')
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toStrictEqual({
      inGracePeriod: false,
      isGracePeriodPro: false,
      isLifetime: false,
      isPro: true,
      status: 'ACTIVE',
      tier: SUBSCRIPTION_TIERS.PRO,
    })
  })

  it('returns grace period PRO tier when in grace period without paid plan', async () => {
    const request = apiRequest('/api/subscription/by-username?username=graceuser')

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

    const response = await GET(request)

    expect(getSubscription).toHaveBeenCalledWith('user-202')
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toStrictEqual({
      inGracePeriod: true,
      isGracePeriodPro: true,
      isLifetime: false,
      isPro: false,
      status: null,
      tier: SUBSCRIPTION_TIERS.FREE,
    })
  })

  it('handles server errors', async () => {
    const request = apiRequest('/api/subscription/by-username?username=erroruser')

    findFirst.mockRejectedValueOnce(new Error('Database error'))

    const response = await GET(request)

    expect(response.status).toBe(500)
    await expect(response.json()).resolves.toStrictEqual({ error: 'Internal Server Error' })
  })
})
