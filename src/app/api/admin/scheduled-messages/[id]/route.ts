import type { Prisma } from '@prisma/client'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { getServerSession } from '@/lib/api/get-server-session'
import { readBody } from '@/lib/api/request'
import prisma from '@/lib/db'
import { deliveryStats } from '@/lib/server/delivery-stats'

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

const isAdmin = async (request: NextRequest) => {
  const session = await getServerSession(request)
  return session?.user?.role?.includes('admin') === true
}

const unauthorized = () => Response.json({ error: 'Unauthorized' }, { status: 401 })

interface MessageContext {
  params: Promise<{ id: string }>
}

// UPDATE a scheduled message
export const PUT = async (request: NextRequest, context: MessageContext): Promise<Response> => {
  if (!(await isAdmin(request))) {
    return unauthorized()
  }

  const { body, error: bodyError } = await readBody(request)
  if (bodyError) {
    return bodyError
  }
  const parsed = messageUpdate.safeParse(body)
  const updateData = parsed.success ? buildUpdate(parsed.data) : {}
  if (Object.keys(updateData).length === 0) {
    return Response.json({ error: 'No fields to update' }, { status: 400 })
  }

  const { id } = await context.params
  const existingMessage = await prisma.scheduledMessage.findUnique({
    where: { id },
  })

  if (!existingMessage) {
    return Response.json({ error: NOT_FOUND }, { status: 404 })
  }

  // Don't allow editing messages that have already been sent
  if (existingMessage.status === 'DELIVERED') {
    return Response.json(
      { error: 'Cannot edit a message that has already been sent' },
      { status: 400 },
    )
  }

  const updatedMessage = await prisma.scheduledMessage.update({
    data: { ...updateData, updatedAt: new Date() },
    where: { id },
  })

  return Response.json(updatedMessage)
}

// GET a single scheduled message with delivery stats
export const GET = async (request: NextRequest, context: MessageContext): Promise<Response> => {
  if (!(await isAdmin(request))) {
    return unauthorized()
  }

  const { id } = await context.params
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
    return Response.json({ error: NOT_FOUND }, { status: 404 })
  }

  // Get delivery stats
  const groups = await prisma.messageDelivery.groupBy({
    _count: {
      status: true,
    },
    by: ['status'],
    where: {
      scheduledMessageId: id,
    },
  })

  const counts = Object.fromEntries(groups.map((group) => [group.status, group._count.status]))
  const targetUserCount = scheduledMessage.isForAllUsers ? await prisma.user.count() : 1

  return Response.json({
    ...scheduledMessage,
    // Keep the raw grouped counts already exposed by the detail endpoint.
    deliveryStats: { ...counts, ...deliveryStats(counts, targetUserCount) },
  })
}

// DELETE a scheduled message
export const DELETE = async (request: NextRequest, context: MessageContext): Promise<Response> => {
  if (!(await isAdmin(request))) {
    return unauthorized()
  }

  const { id } = await context.params
  const existingMessage = await prisma.scheduledMessage.findUnique({
    where: { id },
  })

  if (!existingMessage) {
    return Response.json({ error: NOT_FOUND }, { status: 404 })
  }

  // If the message is pending, we can delete it completely
  if (existingMessage.status === 'PENDING') {
    await prisma.scheduledMessage.delete({
      where: { id },
    })
    return Response.json({ success: true })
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

  return Response.json({ success: true })
}
