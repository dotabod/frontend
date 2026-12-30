import type { NextRequest } from 'next/server'

import { getServerSession } from '@/lib/api/get-server-session'
import prisma from '@/lib/db'
import { reportError } from '@/lib/report-error'

export const GET = async (request: NextRequest): Promise<Response> => {
  try {
    // Get the current user session
    const session = await getServerSession(request)
    if (!session?.user || !session.user.id) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const userId = session.user.id

    // Find all active gift subscriptions for the user
    const giftSubscriptions = await prisma.subscription.findMany({
      include: {
        giftDetails: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
      where: {
        isGift: true,
        status: 'ACTIVE',
        userId,
      },
    })

    // Check if the user has any active gift subscriptions
    const hasGifts = giftSubscriptions.length > 0

    // Calculate total gift count
    const giftCount = giftSubscriptions.length

    // Check if any subscription is a lifetime gift
    const hasLifetime = giftSubscriptions.some(
      (sub) => sub.giftDetails?.giftType === 'lifetime' || sub.transactionType === 'LIFETIME',
    )

    // Format gift subscriptions for the response
    const formattedGifts = giftSubscriptions.map((sub) => ({
      createdAt: sub.createdAt,
      endDate: sub.currentPeriodEnd,
      giftMessage: sub.giftDetails?.giftMessage ?? '',
      giftQuantity: sub.giftDetails?.giftQuantity ?? 1,
      giftType: sub.giftDetails?.giftType ?? 'monthly',
      id: sub.id,
      senderName: sub.giftDetails?.senderName ?? 'Anonymous',
    }))

    // Find the latest gift expiration date
    let latestExpiration: Date | null = null
    for (const { currentPeriodEnd } of giftSubscriptions) {
      if (currentPeriodEnd && (!latestExpiration || currentPeriodEnd > latestExpiration)) {
        latestExpiration = currentPeriodEnd
      }
    }

    // Create a message based on the gift status
    let giftMessage = ''
    if (hasLifetime) {
      giftMessage = 'You have a lifetime subscription!'
    } else if (hasGifts && latestExpiration) {
      const expirationDate = new Date(latestExpiration)
      giftMessage = `Your Pro subscription is active until ${expirationDate.toLocaleDateString()}`
    } else if (hasGifts) {
      giftMessage = 'You have active gift subscriptions!'
    }

    return Response.json({
      giftCount,
      giftMessage,
      giftSubscriptions: formattedGifts,
      hasGifts,
      hasLifetime,
    })
  } catch (error) {
    reportError('Error fetching gift subscriptions', error)
    return Response.json({ error: 'Failed to fetch gift subscriptions' }, { status: 500 })
  }
}
