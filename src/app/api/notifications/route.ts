import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { getServerSession } from '@/lib/api/get-server-session'
import { readBody, readQuery } from '@/lib/api/request'
import prisma from '@/lib/db'
import { reportError } from '@/lib/report-error'

// Single notifications endpoint for the dashboard. Returns every notification type the
// user has (gift subscriptions + new-feature heads-ups, …), each mapped to a
// type-discriminated shape consumers switch on, plus the gift `hasLifetime` aggregate.
// The bell renders all types; the gift toast in DashboardShell filters to GIFT_SUBSCRIPTION.
const INTERNAL_ERROR = 'Internal server error'
const markAsReadSchema = z.object({
  notificationId: z.string(),
})

const cacheHeaders = { 'Cache-Control': 'private, max-age=15, stale-while-revalidate=30' }

const withUser =
  (handle: (request: NextRequest, userId: string) => Promise<Response>) =>
  async (request: NextRequest): Promise<Response> => {
    try {
      const session = await getServerSession(request)
      if (!session?.user || !session.user.id) {
        return Response.json({ message: 'Unauthorized' }, { status: 401 })
      }
      return await handle(request, session.user.id)
    } catch (error) {
      reportError('Unexpected error in notifications API', error)
      return Response.json({ error: String(error), message: INTERNAL_ERROR }, { status: 500 })
    }
  }

export const GET = withUser(async (request, userId) => {
  try {
    const includeRead = readQuery(request).includeRead === 'true'

    const rows = await prisma.notification.findMany({
      orderBy: {
        createdAt: 'desc',
      },
      select: {
        createdAt: true,
        giftSubscription: {
          select: { giftMessage: true, giftQuantity: true, giftType: true, senderName: true },
        },
        id: true,
        isRead: true,
        type: true,
      },
      where: {
        type: { in: ['GIFT_SUBSCRIPTION', 'NEW_FEATURE'] },
        userId,
        ...(!includeRead && { isRead: false }),
      },
    })

    // Gift aggregate still surfaced here (consumed by the gift toast + admin page).
    const activeSubscriptions = await prisma.subscription.findMany({
      select: {
        giftDetails: { select: { giftType: true } },
        tier: true,
        transactionType: true,
      },
      where: {
        status: 'ACTIVE',
        userId,
      },
    })
    const hasLifetime = activeSubscriptions.some(
      (sub) =>
        sub.giftDetails?.giftType === 'lifetime' ||
        (sub.tier === 'PRO' && sub.transactionType === 'LIFETIME'),
    )

    const notifications = rows.flatMap((n) => {
      if (n.type === 'NEW_FEATURE') {
        return {
          createdAt: n.createdAt,
          id: n.id,
          read: n.isRead,
          type: 'NEW_FEATURE' as const,
        }
      }

      // GIFT_SUBSCRIPTION — drop orphaned rows whose gift was deleted.
      if (!n.giftSubscription) {
        return []
      }

      return {
        createdAt: n.createdAt,
        giftMessage: n.giftSubscription.giftMessage,
        giftQuantity: n.giftSubscription.giftQuantity || 1,
        giftType: n.giftSubscription.giftType,
        id: n.id,
        read: n.isRead,
        senderName: n.giftSubscription.senderName,
        type: 'GIFT_SUBSCRIPTION' as const,
      }
    })

    return Response.json(
      {
        hasLifetime,
        notifications,
        totalNotifications: notifications.length,
      },
      { headers: cacheHeaders },
    )
  } catch (error) {
    reportError('Error fetching notifications', error)
    return Response.json(
      { error: String(error), message: INTERNAL_ERROR },
      { headers: cacheHeaders, status: 500 },
    )
  }
})

export const POST = withUser(async (request, userId) => {
  try {
    const payload = await readBody(request)
    if (payload.error) {
      return payload.error
    }
    const validationResult = markAsReadSchema.safeParse(payload.body)
    if (!validationResult.success) {
      return Response.json(
        {
          errors: z.treeifyError(validationResult.error),
          message: 'Invalid request body',
        },
        { status: 400 },
      )
    }

    const { notificationId } = validationResult.data

    // Scope the update to the caller's own notifications.
    const notification = await prisma.notification.findFirst({
      where: {
        id: notificationId,
        userId,
      },
    })

    if (!notification) {
      return Response.json({ message: 'Notification not found' }, { status: 404 })
    }

    await prisma.notification.update({
      data: {
        isRead: true,
        updatedAt: new Date(),
      },
      where: {
        id: notificationId,
      },
    })

    return Response.json({ message: 'Notification marked as read' })
  } catch (error) {
    reportError('Error marking notification as read', error)
    return Response.json({ error: String(error), message: INTERNAL_ERROR }, { status: 500 })
  }
})
