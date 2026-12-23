import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'

import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { withMethods } from '@/lib/api-middlewares/with-methods'
import { getServerSession } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'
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

const handler = async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session?.user || !session.user.id) {
    res.status(401).json({ message: 'Unauthorized' })
    return
  }

  if (session.user.role?.includes('admin') !== true) {
    res.status(401).json({ error: 'Unauthorized' })
    return
  }

  try {
    const userId = session.user.id

    // Get gift type from query parameter or default to monthly
    const giftType = req.query.giftType === '' ? 'monthly' : (req.query.giftType ?? 'monthly')
    const validGiftTypes = ['monthly', 'annual', 'lifetime']

    if (Array.isArray(giftType) || !validGiftTypes.includes(giftType)) {
      res.status(400).json({ message: 'Invalid gift type. Must be monthly, annual, or lifetime' })
      return
    }

    // Get gift message from request body or use default
    const payload: unknown = req.body
    const body = giftBody.parse(payload instanceof Object ? payload : {})
    const giftMessage = body.giftMessage ?? 'This is a test gift message. Enjoy your subscription!'

    // Get gift quantity from request body or use default
    const giftQuantity = Math.trunc(Number(body.giftQuantity ?? '1'))

    // Validate gift quantity
    if (Number.isNaN(giftQuantity) || giftQuantity < 1) {
      res.status(400).json({ message: 'Gift quantity must be a positive number' })
      return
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

    // Create a test subscription with isGift flag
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

    // Create a gift subscription record
    const giftSubscription = await prisma.giftSubscription.create({
      data: {
        giftMessage,
        giftQuantity: finalGiftQuantity,
        giftType,
        senderName: 'Test Sender',
        subscriptionId: subscription.id,
      },
    })

    // Create a notification for the gift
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

    res.status(200).json({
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
    res.status(500).json({ error: String(error), message: 'Internal server error' })
  }
}

export default withMethods(['GET', 'POST'], withAuthentication(handler))
