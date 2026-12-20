import type { GiftSubscription, Subscription } from '@prisma/client'
import { describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'

import { createApiMocks } from '../api-fixtures'
import { sessionCookies } from '../session-fixture'

const { default: handler } = await import('@/pages/api/user/gift-subscriptions')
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
  createApiMocks({ cookies: await sessionCookies('user-123'), method: 'GET' })

describe('gift-subscriptions API', () => {
  const subscriptions: { findMany: () => Promise<GiftRow[]> } = prisma.subscription
  const findMany = vi.spyOn(subscriptions, 'findMany')

  it('returns 405 for non-GET methods', async () => {
    const { req, res } = createApiMocks({ method: 'POST' })
    await handler(req, res)
    expect(res.statusCode).toBe(405)
    expect(res._getJSONData()).toStrictEqual({ error: 'Method not allowed' })
    expect(findMany).not.toHaveBeenCalled()
  })

  it('returns 401 for unauthenticated requests', async () => {
    const { req, res } = createApiMocks({ method: 'GET' })
    await handler(req, res)
    expect(findMany).not.toHaveBeenCalled()
    expect(res.statusCode).toBe(401)
    expect(res._getJSONData()).toStrictEqual({ error: 'Unauthorized' })
  })

  it('returns no gifts when user has no gift subscriptions', async () => {
    const { req, res } = await authenticatedRequest()
    findMany.mockResolvedValue([])
    await handler(req, res)

    expect(findMany).toHaveBeenCalledExactlyOnceWith({
      include: { giftDetails: true },
      orderBy: { createdAt: 'desc' },
      where: { isGift: true, status: 'ACTIVE', userId: 'user-123' },
    })
    expect(res.statusCode).toBe(200)
    expect(res._getJSONData()).toStrictEqual({
      giftCount: 0,
      giftMessage: '',
      giftSubscriptions: [],
      hasGifts: false,
      hasLifetime: false,
    })
  })

  it.each([1, 2])('formats %i gifts using the latest expiration', async (count) => {
    const { req, res } = await authenticatedRequest()
    const latest = new Date('2025-01-01')
    findMany.mockResolvedValue(
      [
        giftRow('sub-123', '2025-01-01', 'John Doe'),
        giftRow('sub-456', '2024-12-01', 'Jane Smith'),
      ].slice(0, count),
    )
    await handler(req, res)
    expect(res.statusCode).toBe(200)
    expect(res._getJSONData()).toStrictEqual({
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
    const { req, res } = await authenticatedRequest()
    findMany.mockResolvedValue([giftRow('sub-123', '2025-01-01', null)])
    await handler(req, res)
    expect(res.statusCode).toBe(200)
    expect(res._getJSONData()).toMatchObject({ giftSubscriptions: [{ senderName: 'Anonymous' }] })
  })

  it('handles database errors correctly', async () => {
    const { req, res } = await authenticatedRequest()
    findMany.mockRejectedValue(new Error('Database error'))
    await handler(req, res)
    expect(res.statusCode).toBe(500)
    expect(res._getJSONData()).toStrictEqual({ error: 'Failed to fetch gift subscriptions' })
  })
})
