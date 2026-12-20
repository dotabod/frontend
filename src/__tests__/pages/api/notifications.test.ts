import type { GiftSubscription, Notification, Prisma, Subscription } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'

import { createApiMocks } from './api-fixtures'
import { apiSession, getServerSession } from './session-fixture'

const { default: handler } = await import('@/pages/api/notifications')

type NotificationRow = Pick<Notification, 'id' | 'userId' | 'createdAt' | 'type' | 'isRead'> & {
  giftSubscription?: Pick<
    GiftSubscription,
    'senderName' | 'giftQuantity' | 'giftType' | 'giftMessage'
  > | null
}
type SubscriptionRow = Pick<Subscription, 'tier' | 'transactionType'> & {
  giftDetails?: Pick<GiftSubscription, 'giftType'> | null
}

describe('notifications API', () => {
  const notifications: {
    findFirst: () => Promise<Pick<Notification, 'id' | 'userId'> | null>
    findMany: (args: Prisma.NotificationFindManyArgs) => Promise<NotificationRow[]>
    update: (args: Prisma.NotificationUpdateArgs) => Promise<Pick<Notification, 'id'>>
  } = prisma.notification
  const subscriptions: { findMany: () => Promise<SubscriptionRow[]> } = prisma.subscription
  const findFirst = vi.spyOn(notifications, 'findFirst')
  const findMany = vi.spyOn(notifications, 'findMany')
  const update = vi.spyOn(notifications, 'update')
  const findSubscriptions = vi.spyOn(subscriptions, 'findMany')

  beforeEach(() => {
    getServerSession.mockResolvedValue(apiSession({ id: 'u1' }))
    findSubscriptions.mockResolvedValue([])
    findMany.mockResolvedValue([])
  })

  it('GET 401 when unauthenticated', async () => {
    getServerSession.mockResolvedValue(null)
    const { req, res } = createApiMocks({ method: 'GET' })
    await handler(req, res)
    expect(res.statusCode).toBe(401)
  })

  it('GET maps gift + new_feature rows and drops orphaned gifts', async () => {
    findMany.mockResolvedValue([
      {
        createdAt: new Date(),
        giftSubscription: {
          giftMessage: 'hi',
          giftQuantity: 2,
          giftType: 'monthly',
          senderName: 'Bob',
        },
        id: 'g1',
        isRead: false,
        type: 'GIFT_SUBSCRIPTION',
        userId: 'u1',
      },
      {
        createdAt: new Date(),
        giftSubscription: null,
        id: 'f1',
        isRead: false,
        type: 'NEW_FEATURE',
        userId: 'u1',
      },
      // orphaned gift (its giftSubscription row was deleted) → dropped
      {
        createdAt: new Date(),
        giftSubscription: null,
        id: 'g2',
        isRead: false,
        type: 'GIFT_SUBSCRIPTION',
        userId: 'u1',
      },
    ])

    const { req, res } = createApiMocks({ method: 'GET', query: { includeRead: 'true' } })
    await handler(req, res)

    expect(res.statusCode).toBe(200)
    expect(res._getJSONData()).toMatchObject({
      hasLifetime: false,
      notifications: [
        {
          giftQuantity: 2,
          giftType: 'monthly',
          id: 'g1',
          senderName: 'Bob',
          type: 'GIFT_SUBSCRIPTION',
        },
        { id: 'f1', type: 'NEW_FEATURE' },
      ],
      totalNotifications: 2,
    })
    expect(res._getJSONData()).not.toHaveProperty('notifications.1.senderName')
  })

  it('GET reports hasLifetime from active subscriptions', async () => {
    findSubscriptions.mockResolvedValue([
      { giftDetails: { giftType: 'lifetime' }, tier: 'PRO', transactionType: 'LIFETIME' },
    ])
    const { req, res } = createApiMocks({ method: 'GET' })
    await handler(req, res)
    expect(res._getJSONData()).toMatchObject({ hasLifetime: true })
  })

  it('GET defaults to unread-only unless includeRead=true', async () => {
    const { req, res } = createApiMocks({ method: 'GET' })
    await handler(req, res)
    expect(findMany.mock.calls[0][0]).toMatchObject({ where: { isRead: false, userId: 'u1' } })
  })

  it('POST marks a notification read', async () => {
    findFirst.mockResolvedValue({ id: 'n1', userId: 'u1' })
    update.mockResolvedValue({ id: 'n1' })
    const { req, res } = createApiMocks({ body: { notificationId: 'n1' }, method: 'POST' })
    await handler(req, res)
    expect(res.statusCode).toBe(200)
    const timestamp: unknown = expect.any(Date)
    expect(update).toHaveBeenCalledWith({
      data: { isRead: true, updatedAt: timestamp },
      where: { id: 'n1' },
    })
  })

  it("POST 404 when the notification isn't the caller's", async () => {
    findFirst.mockResolvedValue(null)
    const { req, res } = createApiMocks({ body: { notificationId: 'n1' }, method: 'POST' })
    await handler(req, res)
    expect(res.statusCode).toBe(404)
    expect(update).not.toHaveBeenCalled()
  })

  it('POST 400 on an invalid body', async () => {
    const { req, res } = createApiMocks({ body: {}, method: 'POST' })
    await handler(req, res)
    expect(res.statusCode).toBe(400)
  })

  it('405 on an unsupported method', async () => {
    const { req, res } = createApiMocks({ method: 'PUT' })
    await handler(req, res)
    expect(res.statusCode).toBe(405)
  })
})
