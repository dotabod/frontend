import type { GiftSubscription, Subscription } from '@prisma/client'
import { describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'

import { apiRequest } from '../api-fixtures'
import { sessionCookies } from '../session-fixture'

const route = await import('@/app/api/user/gift-subscriptions/route')
const createdAt = new Date('2024-11-01T12:00:00Z')
type GiftRow = Pick<Subscription, 'id' | 'createdAt' | 'currentPeriodEnd' | 'transactionType'> & {
  giftDetails?: Pick<
    GiftSubscription,
    'senderName' | 'giftMessage' | 'giftQuantity' | 'giftType'
  > | null
}

const giftRow = (id: string, end: string, senderName: string | null): GiftRow => ({
  createdAt,
  currentPeriodEnd: new Date(end),
  giftDetails:
    senderName === null
      ? null
      : { giftMessage: '', giftQuantity: 1, giftType: 'monthly', senderName },
  id,
  transactionType: 'RECURRING',
})

const authenticatedRequest = async () =>
  apiRequest('/api/user/gift-subscriptions', { cookies: await sessionCookies('user-123') })

describe('gift-subscriptions API', () => {
  const subscriptions: { findMany: () => Promise<GiftRow[]> } = prisma.subscription
  const findMany = vi.spyOn(subscriptions, 'findMany')

  it('accepts only GET, so Next answers 405 for the rest', () => {
    expect(Object.keys(route)).toStrictEqual(['GET'])
  })

  it('returns 401 for unauthenticated requests', async () => {
    const request = apiRequest('/api/user/gift-subscriptions')
    const response = await route.GET(request)
    expect(findMany).not.toHaveBeenCalled()
    expect(response.status).toBe(401)
    await expect(response.json()).resolves.toStrictEqual({ error: 'Unauthorized' })
  })

  it('returns no gifts when user has no gift subscriptions', async () => {
    const request = await authenticatedRequest()
    findMany.mockResolvedValue([])
    const response = await route.GET(request)

    expect(findMany).toHaveBeenCalledExactlyOnceWith({
      include: { giftDetails: true },
      orderBy: { createdAt: 'desc' },
      where: { isGift: true, status: 'ACTIVE', userId: 'user-123' },
    })
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toStrictEqual({
      giftCount: 0,
      giftMessage: '',
      giftSubscriptions: [],
      hasGifts: false,
      hasLifetime: false,
    })
  })

  it.each([1, 2])('formats %i gifts using the latest expiration', async (count) => {
    const request = await authenticatedRequest()
    const latest = new Date('2025-01-01')
    findMany.mockResolvedValue(
      [
        giftRow('sub-123', '2025-01-01', 'John Doe'),
        giftRow('sub-456', '2024-12-01', 'Jane Smith'),
      ].slice(0, count),
    )
    const response = await route.GET(request)
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toStrictEqual({
      giftCount: count,
      giftMessage: `Your Pro subscription is active until ${latest.toLocaleDateString()}`,
      giftSubscriptions: [
        {
          createdAt: createdAt.toISOString(),
          endDate: latest.toISOString(),
          giftMessage: '',
          giftQuantity: 1,
          giftType: 'monthly',
          id: 'sub-123',
          senderName: 'John Doe',
        },
        {
          createdAt: createdAt.toISOString(),
          endDate: '2024-12-01T00:00:00.000Z',
          giftMessage: '',
          giftQuantity: 1,
          giftType: 'monthly',
          id: 'sub-456',
          senderName: 'Jane Smith',
        },
      ].slice(0, count),
      hasGifts: true,
      hasLifetime: false,
    })
  })

  it('handles anonymous gift senders', async () => {
    const request = await authenticatedRequest()
    findMany.mockResolvedValue([giftRow('sub-123', '2025-01-01', null)])
    const response = await route.GET(request)
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toMatchObject({
      giftSubscriptions: [{ senderName: 'Anonymous' }],
    })
  })

  it('handles database errors correctly', async () => {
    const request = await authenticatedRequest()
    findMany.mockRejectedValue(new Error('Database error'))
    const response = await route.GET(request)
    expect(response.status).toBe(500)
    await expect(response.json()).resolves.toStrictEqual({
      error: 'Failed to fetch gift subscriptions',
    })
  })
})
