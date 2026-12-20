import type { Prisma } from '@prisma/client'
import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth/next'
import { z } from 'zod'

import { authOptions } from '@/lib/auth'
import prisma from '@/lib/db'

const NOT_FOUND = 'Scheduled message not found'
const messageUpdate = z.object({
  isForAllUsers: z.boolean().optional(),
  message: z.string().nullish(),
  sendAt: z.union([z.string(), z.number()]).nullish(),
  userId: z.string().nullish(),
})

const buildUpdate = function buildUpdate({
  message,
  sendAt,
  userId,
  isForAllUsers,
}: z.infer<typeof messageUpdate>) {
  const updateData: Prisma.ScheduledMessageUncheckedUpdateInput = {}
  if (message !== null && message !== undefined && message !== '') {
    updateData.message = message
  }
  if (sendAt !== null && sendAt !== undefined && sendAt !== 0 && sendAt !== '') {
    updateData.sendAt = new Date(sendAt)
  }

  // Handle the isForAllUsers and userId logic
  if (isForAllUsers !== undefined) {
    updateData.isForAllUsers = isForAllUsers
    if (isForAllUsers) {
      updateData.userId = null
    } else if (userId !== null && userId !== undefined && userId !== '') {
      updateData.userId = userId
    }
  } else if (userId !== undefined) {
    updateData.userId = userId
    updateData.isForAllUsers = false
  }

  return updateData
}

const updateMessage = async function updateMessage(
  req: NextApiRequest,
  res: NextApiResponse,
  id: string,
) {
  const parsed = messageUpdate.safeParse(req.body)
  const updateData = parsed.success ? buildUpdate(parsed.data) : {}
  if (Object.keys(updateData).length === 0) {
    res.status(400).json({ error: 'No fields to update' })
    return
  }

  const existingMessage = await prisma.scheduledMessage.findUnique({
    where: { id },
  })

  if (!existingMessage) {
    res.status(404).json({ error: NOT_FOUND })
    return
  }

  // Don't allow editing messages that have already been sent
  if (existingMessage.status === 'DELIVERED') {
    res.status(400).json({ error: 'Cannot edit a message that has already been sent' })
    return
  }

  const updatedMessage = await prisma.scheduledMessage.update({
    data: { ...updateData, updatedAt: new Date() },
    where: { id },
  })

  res.status(200).json(updatedMessage)
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (session?.user?.role?.includes('admin') !== true) {
    res.status(401).json({ error: 'Unauthorized' })
    return
  }

  const { id } = req.query

  if (id === undefined || Array.isArray(id)) {
    res.status(400).json({ error: 'Invalid ID' })
    return
  }

  // GET a single scheduled message with delivery stats
  if (req.method === 'GET') {
    const scheduledMessage = await prisma.scheduledMessage.findUnique({
      include: {
        user: {
          select: {
            email: true,
            id: true,
            name: true,
          },
        },
      },
      where: { id },
    })

    if (!scheduledMessage) {
      res.status(404).json({ error: NOT_FOUND })
      return
    }

    // Get delivery stats
    const deliveryStats = await prisma.messageDelivery.groupBy({
      _count: {
        status: true,
      },
      by: ['status'],
      where: {
        scheduledMessageId: id,
      },
    })

    const stats = {
      cancelled: 0,
      delivered: 0,
      pending: 0,
      ...Object.fromEntries(deliveryStats.map((stat) => [stat.status, stat._count.status])),
    }

    // Get total user count for percentage calculations
    const totalUsers = await prisma.user.count()
    const targetUserCount = scheduledMessage.isForAllUsers ? totalUsers : 1

    res.status(200).json({
      ...scheduledMessage,
      deliveryStats: {
        ...stats,
        cancelledPercent: Math.round((stats.cancelled / targetUserCount) * 100),
        deliveredPercent: Math.round((stats.delivered / targetUserCount) * 100),
        pendingPercent: Math.round((stats.pending / targetUserCount) * 100),
        totalTargetUsers: targetUserCount,
      },
    })
    return
  }

  // UPDATE a scheduled message
  if (req.method === 'PUT') {
    await updateMessage(req, res, id)
    return
  }

  // DELETE a scheduled message
  if (req.method === 'DELETE') {
    const existingMessage = await prisma.scheduledMessage.findUnique({
      where: { id },
    })

    if (!existingMessage) {
      res.status(404).json({ error: NOT_FOUND })
      return
    }

    // If the message is pending, we can delete it completely
    if (existingMessage.status === 'PENDING') {
      await prisma.scheduledMessage.delete({
        where: { id },
      })
      res.status(200).json({ success: true })
      return
    }

    // If the message is already being processed, mark it and its pending
    // deliveries as cancelled atomically.
    await prisma.$transaction(async (tx) => {
      await tx.scheduledMessage.update({
        data: { status: 'CANCELLED', updatedAt: new Date() },
        where: { id },
      })

      await tx.messageDelivery.updateMany({
        data: { status: 'CANCELLED', updatedAt: new Date() },
        where: {
          scheduledMessageId: id,
          status: 'PENDING',
        },
      })
    })

    res.status(200).json({ success: true })
    return
  }

  res.status(405).json({ error: 'Method not allowed' })
}
