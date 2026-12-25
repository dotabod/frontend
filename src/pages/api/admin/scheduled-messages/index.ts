import type { MessageStatus } from '@prisma/client'
import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'

import { getServerSession } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/db'
import { reportError } from '@/lib/report-error'
import { deliveryStats } from '@/lib/server/delivery-stats'

const scheduledMessageInput = z.object({
  isForAllUsers: z.boolean().optional(),
  message: z.string().min(1),
  sendAt: z.union([z.string().min(1), z.number().refine((value) => value !== 0)]),
  userId: z.string().nullish(),
})

// Count in the database. A broadcast has a delivery row for every user, so
// loading the rows just to count them grows with the user base.
const countDeliveries = async function countDeliveries(messageIds: string[]) {
  const groups = await prisma.messageDelivery.groupBy({
    _count: {
      status: true,
    },
    by: ['scheduledMessageId', 'status'],
    where: {
      scheduledMessageId: { in: messageIds },
    },
  })

  const countsByMessage = new Map<string, Partial<Record<MessageStatus, number>>>()
  for (const { _count, scheduledMessageId, status } of groups) {
    countsByMessage.set(scheduledMessageId, {
      ...countsByMessage.get(scheduledMessageId),
      [status]: _count.status,
    })
  }
  return countsByMessage
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (session?.user?.role?.includes('admin') !== true) {
    res.status(401).json({ error: 'Unauthorized' })
    return
  }

  if (req.method === 'GET') {
    const scheduledMessages = await prisma.scheduledMessage.findMany({
      include: {
        user: {
          select: {
            email: true,
            id: true,
            name: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
      take: 100,
    })

    const [countsByMessage, totalUsers] = await Promise.all([
      countDeliveries(scheduledMessages.map(({ id }) => id)),
      // Get total user count for percentage calculations
      prisma.user.count(),
    ])

    const messagesWithStats = scheduledMessages.map((message) => ({
      ...message,
      deliveryStats: deliveryStats(
        countsByMessage.get(message.id) ?? {},
        message.isForAllUsers ? totalUsers : 1,
      ),
    }))

    res.status(200).json(messagesWithStats)
    return
  }

  if (req.method === 'POST') {
    const parsed = scheduledMessageInput.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({ error: 'Missing required fields' })
      return
    }

    const { message, sendAt, userId, isForAllUsers } = parsed.data
    const targetId = userId ?? ''
    if (isForAllUsers !== true && !targetId) {
      res.status(400).json({ error: 'Either userId or isForAllUsers must be provided' })
      return
    }

    // If we have a userId and it's not for all users, we need to find the actual user ID
    // From the accounts table using the provider account ID
    let actualUserId: string | null = null
    if (isForAllUsers !== true && targetId) {
      try {
        // Find the user associated with this provider account ID (from Twitch)
        const account = await prisma.account.findFirst({
          select: {
            userId: true,
          },
          where: {
            providerAccountId: targetId,
          },
        })

        if (!account) {
          res.status(404).json({ error: 'User not found with the provided account ID' })
          return
        }

        actualUserId = account.userId
      } catch (error) {
        reportError('Error finding user by provider account ID', error)
        res.status(500).json({ error: 'Failed to process user ID' })
        return
      }
    }

    // When creating the scheduled message, ensure proper date handling
    try {
      const createdMessage = await prisma.scheduledMessage.create({
        data: {
          isForAllUsers,
          message,
          sendAt: new Date(sendAt),
          userId: actualUserId,
        },
      })

      res.status(200).json(createdMessage)
      return
    } catch (error) {
      reportError('Error creating scheduled message', error)
      res.status(500).json({ error: 'Failed to create scheduled message' })
      return
    }
  }

  res.status(405).json({ error: 'Method not allowed' })
}
