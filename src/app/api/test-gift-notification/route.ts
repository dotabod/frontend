import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { getServerSession } from '@/lib/api/get-server-session'
import { readBody, readQuery } from '@/lib/api/request'
import prisma from '@/lib/db'
import { reportError } from '@/lib/report-error'

const summarizeGifts = function summarizeGifts(
  gifts: { giftDetails: { giftType: string; giftQuantity: number } | null }[],
) {
  let totalGiftedMonths = 0
  for (const { giftDetails } of gifts) {
    if (giftDetails?.giftType === 'lifetime') {
      return { hasLifetime: true, totalGiftedMonths: 'lifetime' }
    }
    if (giftDetails?.giftType === 'annual') {
      totalGiftedMonths += 12 * (giftDetails.giftQuantity || 1)
    } else if (giftDetails?.giftType === 'monthly') {
      totalGiftedMonths += giftDetails.giftQuantity || 1
    }
  }
  return { hasLifetime: false, totalGiftedMonths }
}

const giftBody = z.object({
  giftMessage: z.string().nullish(),
  giftQuantity: z.unknown().optional(),
})

const getGiftEndDate = function getGiftEndDate(giftType: string, finalGiftQuantity: number) {
  // Calculate the end date based on quantity
  // 30 days from now
  const currentPeriodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)

  // If quantity > 1, extend the period end date
  if (finalGiftQuantity > 1) {
    if (giftType === 'monthly') {
      // Add (quantity - 1) months to the end date
      currentPeriodEnd.setMonth(currentPeriodEnd.getMonth() + (finalGiftQuantity - 1))
    } else if (giftType === 'annual') {
      // Add (quantity - 1) years to the end date
      currentPeriodEnd.setFullYear(currentPeriodEnd.getFullYear() + (finalGiftQuantity - 1))
    }
  }

  return currentPeriodEnd
}

const handler = async (request: NextRequest): Promise<Response> => {
  const session = await getServerSession(request)
  if (!session?.user || !session.user.id) {
    return Response.json({ message: 'Unauthorized' }, { status: 401 })
  }

  if (session.user.role?.includes('admin') !== true) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const userId = session.user.id

    // Get gift type from query parameter or default to monthly
    const query = readQuery(request)
    const giftType = query.giftType === '' ? 'monthly' : (query.giftType ?? 'monthly')
    const validGiftTypes = ['monthly', 'annual', 'lifetime']

    if (Array.isArray(giftType) || !validGiftTypes.includes(giftType)) {
      return Response.json(
        { message: 'Invalid gift type. Must be monthly, annual, or lifetime' },
        { status: 400 },
      )
    }

    // Get gift message from request body or use default
    const { body: payload, error } = await readBody(request)
    if (error) {
      return error
    }
    const body = giftBody.parse(payload instanceof Object ? payload : {})
    const giftMessage = body.giftMessage ?? 'This is a test gift message. Enjoy your subscription!'

    // Get gift quantity from request body or use default
    const giftQuantity = Math.trunc(Number(body.giftQuantity ?? '1'))

    if (Number.isNaN(giftQuantity) || giftQuantity < 1) {
      return Response.json({ message: 'Gift quantity must be a positive number' }, { status: 400 })
    }

    // For lifetime, enforce quantity = 1
    const finalGiftQuantity = giftType === 'lifetime' ? 1 : giftQuantity

    // Check if user already has a lifetime subscription
    if (giftType === 'lifetime') {
      const existingLifetime = await prisma.subscription.findFirst({
        where: {
          OR: [
            {
              transactionType: 'LIFETIME',
            },
            {
              giftDetails: {
                giftType: 'lifetime',
              },
              isGift: true,
            },
          ],
          status: 'ACTIVE',
          userId,
        },
      })

      if (existingLifetime) {
        // For testing purposes, we'll still create the notification but add a warning
        console.warn(
          `User ${userId} already has a lifetime subscription but creating a test notification anyway`,
        )
      }
    }

    const currentPeriodEnd = getGiftEndDate(giftType, finalGiftQuantity)

    const subscription = await prisma.subscription.create({
      data: {
        cancelAtPeriodEnd: false,
        currentPeriodEnd,
        isGift: true,
        status: 'ACTIVE',
        tier: 'PRO',
        transactionType: 'RECURRING',
        userId,
      },
    })

    const giftSubscription = await prisma.giftSubscription.create({
      data: {
        giftMessage,
        giftQuantity: finalGiftQuantity,
        giftType,
        senderName: 'Test Sender',
        subscriptionId: subscription.id,
      },
    })

    const notification = await prisma.notification.create({
      data: {
        giftSubscriptionId: giftSubscription.id,
        isRead: false,
        type: 'GIFT_SUBSCRIPTION',
        userId,
      },
    })

    // Get total active gift subscriptions for this user
    const activeGiftSubscriptions = await prisma.subscription.findMany({
      include: {
        giftDetails: true,
      },
      where: {
        isGift: true,
        status: 'ACTIVE',
        userId,
      },
    })

    const { hasLifetime, totalGiftedMonths } = summarizeGifts(activeGiftSubscriptions)

    return Response.json({
      giftSubscription,
      hasLifetime,
      message: 'Test gift notification created',
      notification,
      subscription,
      success: true,
      totalGiftedMonths,
    })
  } catch (error) {
    reportError('Error creating test gift notification', error)
    return Response.json(
      { error: String(error), message: 'Internal server error' },
      { status: 500 },
    )
  }
}

// oxlint-disable-next-line react-doctor/nextjs-no-side-effect-in-get-handler -- Admin-only test route that has always accepted GET.
export const GET = withAuthentication(handler)
export const POST = withAuthentication(handler)
