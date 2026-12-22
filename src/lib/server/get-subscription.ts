import { SubscriptionStatus, TransactionType } from '@prisma/client'
import type { Prisma } from '@prisma/client'

import prisma from '@/lib/db'
import {
  GRACE_PERIOD_END,
  isInGracePeriod,
  isSubscriptionActive,
  SUBSCRIPTION_TIERS,
} from '@/utils/subscription'

// Validation
// If (PRICE_IDS.some((price) => !price.monthly || !price.annual || !price.lifetime)) {
//   Throw new Error(
//     `Missing required Stripe price IDs in environment variables, found: ${PRICE_IDS.filter(
//       (price) => !price.monthly || !price.annual || !price.lifetime,
//     )}`,
//   )
// }
export const getSubscription = async function getSubscription(
  userId: string,
  tx?: Prisma.TransactionClient,
) {
  const db = tx ?? prisma

  // Find all active subscriptions for the user
  const subscriptions = await db.subscription.findMany({
    orderBy: [
      // Prioritize active status first
      { status: 'asc' },
      // Then prioritize lifetime subscriptions
      { transactionType: 'desc' },
      // Then most recent
      { createdAt: 'desc' },
    ],
    select: {
      cancelAtPeriodEnd: true,
      createdAt: true,
      currentPeriodEnd: true,
      giftDetails: {
        select: {
          giftMessage: true,
          giftQuantity: true,
          giftType: true,
          senderName: true,
        },
      },
      id: true,
      isGift: true,
      metadata: true,
      status: true,
      stripeCustomerId: true,
      stripePriceId: true,
      stripeSubscriptionId: true,
      tier: true,
      transactionType: true,
    },
    where: {
      OR: [
        // Active or trialing subscriptions - exclude gift markers
        {
          isGift: false,
          status: {
            in: [
              SubscriptionStatus.ACTIVE,
              SubscriptionStatus.TRIALING,
              SubscriptionStatus.PAST_DUE,
            ],
          },
        },
        // Include lifetime subscriptions that are not canceled
        {
          status: { in: [SubscriptionStatus.ACTIVE] },
          transactionType: 'LIFETIME',
        },
      ],
      userId,
    },
  })

  // Prioritize active or trialing subscriptions
  const activeSubscription = subscriptions.find(
    (sub) => isSubscriptionActive(sub) && Boolean(sub.stripeSubscriptionId),
  )

  if (activeSubscription) {
    return activeSubscription
  }

  // If no active subscription found, check if we should create a virtual subscription
  // If no subscriptions found
  if (subscriptions.length === 0) {
    // Handle grace period
    if (isInGracePeriod()) {
      return {
        cancelAtPeriodEnd: true,
        createdAt: new Date(),
        currentPeriodEnd: GRACE_PERIOD_END,
        giftDetails: null,
        isGift: false,
        // Specifically mark as grace period virtual subscription
        isGracePeriodVirtual: true,
        // Mark as virtual subscription for grace period
        isVirtual: true,
        status: SubscriptionStatus.TRIALING,
        stripeCustomerId: '',
        stripePriceId: '',
        stripeSubscriptionId: null,
        tier: SUBSCRIPTION_TIERS.PRO,
        transactionType: TransactionType.RECURRING,
      }
    }

    return null
  }

  // Return the first subscription (based on our ordering)
  return subscriptions[0]
}
