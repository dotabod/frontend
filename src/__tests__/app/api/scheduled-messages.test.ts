import type { Prisma, ScheduledMessage } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'

import { apiRequest, routeContext } from './api-fixtures'
import { apiSession, getServerSession, sessionCookies } from './session-fixture'

const { GET: list } = await import('@/app/api/admin/scheduled-messages/route')
const { GET: detail } = await import('@/app/api/admin/scheduled-messages/[id]/route')

type Message = Pick<ScheduledMessage, 'id' | 'isForAllUsers'>
const messages: {
  findMany: (args: Prisma.ScheduledMessageFindManyArgs) => Promise<Message[]>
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

  it('counts deliveries per message with one grouped query and no delivery rows', async () => {
    const direct = { id: 'direct', isForAllUsers: false }
    const unsent = { id: 'unsent', isForAllUsers: false }
    findMany.mockResolvedValue([broadcast, direct, unsent])
    groupBy.mockResolvedValue([
      { _count: { status: 1 }, scheduledMessageId: 'direct', status: 'PENDING' },
      { _count: { status: 3 }, scheduledMessageId: 'broadcast', status: 'DELIVERED' },
      { _count: { status: 1 }, scheduledMessageId: 'broadcast', status: 'PENDING' },
      { _count: { status: 1 }, scheduledMessageId: 'broadcast', status: 'CANCELLED' },
      { _count: { status: 1 }, scheduledMessageId: 'broadcast', status: 'FAILED' },
    ])
    const res = await list(apiRequest('/api/admin/scheduled-messages'))
    expect(res.status).toBe(200)
    const none = {
      cancelled: 0,
      cancelledPercent: 0,
      delivered: 0,
      deliveredPercent: 0,
      pending: 0,
      pendingPercent: 0,
      totalTargetUsers: 1,
    }
    await expect(res.json()).resolves.toStrictEqual([
      { ...broadcast, deliveryStats: expected },
      { ...direct, deliveryStats: { ...none, pending: 1, pendingPercent: 100 } },
      { ...unsent, deliveryStats: none },
    ])
    expect(findMany.mock.calls[0]?.[0].include).not.toHaveProperty('deliveries')
    expect(count).toHaveBeenCalledOnce()
    expect(groupBy.mock.calls).toMatchObject([
      [
        {
          by: ['scheduledMessageId', 'status'],
          where: { scheduledMessageId: { in: ['broadcast', 'direct', 'unsent'] } },
        },
      ],
    ])
  })

  it('uses grouped counts for the same percentages on the detail route', async () => {
    findUnique.mockResolvedValue(broadcast)
    groupBy.mockResolvedValue([
      { _count: { status: 3 }, status: 'DELIVERED' },
      { _count: { status: 1 }, status: 'CANCELLED' },
      { _count: { status: 1 }, status: 'PENDING' },
      { _count: { status: 1 }, status: 'FAILED' },
    ])
    const request = apiRequest('/api/admin/scheduled-messages/broadcast', {
      cookies: await sessionCookies('operator', 'admin'),
    })
    const res = await detail(request, routeContext({ id: broadcast.id }))
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toMatchObject({ deliveryStats: expected })
  })

  it('returns numeric zero percentages when a broadcast has no recipients', async () => {
    count.mockResolvedValue(0)
    findMany.mockResolvedValue([broadcast])
    groupBy.mockResolvedValue([])
    const res = await list(apiRequest('/api/admin/scheduled-messages'))
    await expect(res.json()).resolves.toMatchObject([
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
