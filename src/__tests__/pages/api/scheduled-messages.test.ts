import type { MessageDelivery, Prisma, ScheduledMessage } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'

import { createApiMocks } from './api-fixtures'
import { apiSession, getServerSession, sessionCookies } from './session-fixture'

const { default: list } = await import('@/pages/api/admin/scheduled-messages')
const { default: detail } = await import('@/pages/api/admin/scheduled-messages/[id]')

type Message = Pick<ScheduledMessage, 'id' | 'isForAllUsers'>
type Delivery = Pick<MessageDelivery, 'status'>
const messages: {
  findMany: () => Promise<(Message & { deliveries?: Delivery[] })[]>
  findUnique: (args: Prisma.ScheduledMessageFindUniqueArgs) => Promise<Message | null>
} = prisma.scheduledMessage
const findMany = vi.spyOn(messages, 'findMany')
const findUnique = vi.spyOn(messages, 'findUnique')
const count = vi.spyOn(prisma.user, 'count')
const groupBy = vi.mocked(vi.spyOn(prisma.messageDelivery, 'groupBy'), {
  deep: true,
  partial: true,
})

const broadcast = { id: 'broadcast', isForAllUsers: true }
const expected = {
  cancelled: 1,
  cancelledPercent: 17,
  delivered: 3,
  deliveredPercent: 50,
  pending: 1,
  pendingPercent: 17,
  totalTargetUsers: 6,
}

describe('scheduled message delivery statistics', () => {
  beforeEach(() => {
    getServerSession.mockResolvedValue(apiSession({ role: 'admin' }))
    count.mockResolvedValue(6)
  })

  it('counts included deliveries per message without a query per row', async () => {
    findMany.mockResolvedValue([
      {
        ...broadcast,
        deliveries: [
          { status: 'DELIVERED' },
          { status: 'DELIVERED' },
          { status: 'DELIVERED' },
          { status: 'PENDING' },
          { status: 'CANCELLED' },
          { status: 'FAILED' },
        ],
      },
      { deliveries: [{ status: 'PENDING' }], id: 'direct', isForAllUsers: false },
    ])
    const { req, res } = createApiMocks({ method: 'GET' })
    await list(req, res)
    expect(res.statusCode).toBe(200)
    expect(res._getJSONData()).toMatchObject([
      { deliveryStats: expected },
      { deliveryStats: { delivered: 0, pending: 1, pendingPercent: 100, totalTargetUsers: 1 } },
    ])
    expect(count).toHaveBeenCalledOnce()
    expect(groupBy).not.toHaveBeenCalled()
  })

  it('uses grouped counts for the same percentages on the detail route', async () => {
    findUnique.mockResolvedValue(broadcast)
    groupBy.mockResolvedValue([
      { _count: { status: 3 }, status: 'DELIVERED' },
      { _count: { status: 1 }, status: 'CANCELLED' },
      { _count: { status: 1 }, status: 'PENDING' },
      { _count: { status: 1 }, status: 'FAILED' },
    ])
    const { req, res } = createApiMocks({
      cookies: await sessionCookies('operator', 'admin'),
      method: 'GET',
      query: { id: broadcast.id },
    })
    await detail(req, res)
    expect(res.statusCode).toBe(200)
    expect(res._getJSONData()).toMatchObject({ deliveryStats: expected })
  })

  it('returns numeric zero percentages when a broadcast has no recipients', async () => {
    count.mockResolvedValue(0)
    findMany.mockResolvedValue([{ ...broadcast, deliveries: [] }])
    const { req, res } = createApiMocks({ method: 'GET' })
    await list(req, res)
    expect(res._getJSONData()).toMatchObject([
      {
        deliveryStats: {
          cancelledPercent: 0,
          deliveredPercent: 0,
          pendingPercent: 0,
          totalTargetUsers: 0,
        },
      },
    ])
  })
})
