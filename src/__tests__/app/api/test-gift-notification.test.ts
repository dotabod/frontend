import type { GiftSubscription, Subscription } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'

import { apiRequest, routeContext } from './api-fixtures'
import { apiSession, getServerSession } from './session-fixture'

const { POST } = await import('@/app/api/test-gift-notification/route')
const path = '/api/test-gift-notification'
const now = new Date('2026-07-01T00:00:00Z')
const subscription: Subscription = {
  cancelAtPeriodEnd: false,
  createdAt: now,
  currentPeriodEnd: now,
  id: 'sub-123',
  isGift: true,
  metadata: null,
  status: 'ACTIVE',
  stripeCustomerId: null,
  stripePriceId: null,
  stripeSubscriptionId: null,
  tier: 'PRO',
  transactionType: 'RECURRING',
  updatedAt: now,
  userId: 'user-123',
}

const gift: GiftSubscription = {
  createdAt: now,
  giftMessage: 'This is a test gift message. Enjoy your subscription!',
  giftQuantity: 1,
  giftType: 'monthly',
  gifterId: null,
  id: 'gift-123',
  senderName: 'Test Sender',
  subscriptionId: 'sub-123',
  updatedAt: now,
}

describe('test-gift-notification API', () => {
  const subscriptions: {
    findMany: () => Promise<(Subscription & { giftDetails?: GiftSubscription })[]>
  } = prisma.subscription
  const findMany = vi.spyOn(subscriptions, 'findMany')
  const findFirst = vi.spyOn(prisma.subscription, 'findFirst')
  const createSubscription = vi.spyOn(prisma.subscription, 'create')
  const createGift = vi.spyOn(prisma.giftSubscription, 'create')
  const createNotification = vi.spyOn(prisma.notification, 'create')

  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'development')
    getServerSession.mockResolvedValue(apiSession({ role: 'admin' }))
    findFirst.mockResolvedValue(null)
    findMany.mockResolvedValue([])
    createSubscription.mockResolvedValue(subscription)
    createGift.mockResolvedValue(gift)
    createNotification.mockResolvedValue({
      createdAt: now,
      giftSubscriptionId: 'gift-123',
      id: 'notification-123',
      isRead: false,
      type: 'GIFT_SUBSCRIPTION',
      updatedAt: now,
      userId: 'user-123',
    })
  })

  it('rejects unauthenticated requests in production at the middleware', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    getServerSession.mockResolvedValue(null)
    const request = apiRequest(path, { method: 'POST' })
    const response = await POST(request, routeContext({}))
    expect(response.status).toBe(403)
    await expect(response.json()).resolves.toStrictEqual({ message: 'Unauthorized' })
    expect(createSubscription).not.toHaveBeenCalled()
  })

  it.each(['production', 'development'] as const)(
    'returns 401 when the session disappears in %s',
    async (environment) => {
      vi.stubEnv('NODE_ENV', environment)
      getServerSession.mockResolvedValueOnce(apiSession()).mockResolvedValue(null)
      const request = apiRequest(path, { method: 'POST' })
      const response = await POST(request, routeContext({}))
      expect(response.status).toBe(401)
      await expect(response.json()).resolves.toStrictEqual({ message: 'Unauthorized' })
      expect(createSubscription).not.toHaveBeenCalled()
    },
  )

  it('returns 401 when user is not an admin', async () => {
    getServerSession.mockResolvedValue(apiSession({ role: 'user' }))
    const request = apiRequest(path, { method: 'POST' })
    const response = await POST(request, routeContext({}))
    expect(response.status).toBe(401)
    await expect(response.json()).resolves.toStrictEqual({ error: 'Unauthorized' })
    expect(createSubscription).not.toHaveBeenCalled()
  })

  it.each([
    ['invalid-type', '1', 'Invalid gift type. Must be monthly, annual, or lifetime'],
    ['monthly', '-1', 'Gift quantity must be a positive number'],
  ])('rejects type %s and quantity %s', async (giftType, giftQuantity, message) => {
    const request = apiRequest(`${path}?giftType=${giftType}`, {
      body: { giftQuantity },
      method: 'POST',
    })
    const response = await POST(request, routeContext({}))
    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toStrictEqual({ message })
    expect(createSubscription).not.toHaveBeenCalled()
  })

  it('successfully creates a monthly gift notification', async () => {
    createGift.mockResolvedValue({ ...gift, giftQuantity: 2 })
    const request = apiRequest(`${path}?giftType=monthly`, {
      body: { giftMessage: gift.giftMessage, giftQuantity: '2' },
      method: 'POST',
    })
    const response = await POST(request, routeContext({}))
    expect(response.status).toBe(200)
    expect(createGift.mock.calls[0][0].data).toMatchObject({
      giftMessage: gift.giftMessage,
      giftQuantity: 2,
      giftType: 'monthly',
    })
    await expect(response.json()).resolves.toMatchObject({
      giftSubscription: { giftQuantity: 2, giftType: 'monthly' },
      hasLifetime: false,
      message: 'Test gift notification created',
      notification: { id: 'notification-123' },
      success: true,
      totalGiftedMonths: 0,
    })
  })

  it('limits lifetime gifts to one and includes the lifetime aggregate', async () => {
    const lifetimeGift = { ...gift, giftType: 'lifetime' }
    createGift.mockResolvedValue(lifetimeGift)
    findMany.mockResolvedValue([
      { ...subscription, giftDetails: lifetimeGift, transactionType: 'LIFETIME' },
    ])
    const request = apiRequest(`${path}?giftType=lifetime`, {
      body: { giftMessage: gift.giftMessage, giftQuantity: '3' },
      method: 'POST',
    })
    const response = await POST(request, routeContext({}))
    expect(response.status).toBe(200)
    expect(createGift.mock.calls[0][0].data).toMatchObject({
      giftQuantity: 1,
      giftType: 'lifetime',
    })
    await expect(response.json()).resolves.toMatchObject({
      giftSubscription: { giftQuantity: 1, giftType: 'lifetime' },
      hasLifetime: true,
      message: 'Test gift notification created',
      notification: { id: 'notification-123' },
      success: true,
      totalGiftedMonths: 'lifetime',
    })
  })

  it('handles existing lifetime subscription', async () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue()
    findFirst.mockResolvedValue({
      ...subscription,
      id: 'existing-sub-123',
      transactionType: 'LIFETIME',
    })
    createGift.mockResolvedValue({ ...gift, giftType: 'lifetime' })
    const request = apiRequest(`${path}?giftType=lifetime`, { method: 'POST' })
    const response = await POST(request, routeContext({}))
    expect(warn).toHaveBeenCalledOnce()
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toMatchObject({ success: true })
  })

  it('handles server error', async () => {
    const logError = vi.spyOn(console, 'error').mockReturnValue()
    createSubscription.mockRejectedValue(new Error('Database error'))
    const request = apiRequest(`${path}?giftType=monthly`, { method: 'POST' })
    const response = await POST(request, routeContext({}))
    expect(logError).toHaveBeenCalledOnce()
    expect(response.status).toBe(500)
    await expect(response.json()).resolves.toMatchObject({ message: 'Internal server error' })
    expect(createNotification).not.toHaveBeenCalled()
  })
})
