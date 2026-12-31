import type { Prisma } from '@prisma/client'
import { captureException } from '@sentry/nextjs'
import type { Session } from 'next-auth'

import { withAccountId } from '@/lib/api/get-server-session'
import prisma from '@/lib/db'
import { Settings } from '@/lib/default-settings'
import { isLiveStripeSubscription } from '@/lib/stripe/live-subscription'
import {
  GRACE_PERIOD_END,
  isInGracePeriod,
  isSubscriptionActive,
  SUBSCRIPTION_TIERS,
} from '@/utils/subscription'

export const subscriptionRelationQuery = {
  orderBy: [{ status: 'asc' }, { transactionType: 'desc' }, { createdAt: 'desc' }],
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
      {
        isGift: false,
        status: {
          in: ['ACTIVE', 'TRIALING', 'PAST_DUE'],
        },
      },
      {
        status: { in: ['ACTIVE'] },
        transactionType: 'LIFETIME',
      },
    ],
  },
} satisfies Prisma.SubscriptionFindManyArgs

type SettingsSubscriptionRow = Prisma.SubscriptionGetPayload<{
  select: typeof subscriptionRelationQuery.select
}>

export const getSettingsSubscription = function getSettingsSubscription<
  Row extends Pick<SettingsSubscriptionRow, 'status' | 'tier' | 'stripeSubscriptionId'>,
>(subscriptions: Row[]) {
  const activeSubscription = subscriptions.find(
    (sub) =>
      (sub.status === 'ACTIVE' || sub.status === 'TRIALING') && Boolean(sub.stripeSubscriptionId),
  )

  const subscription = activeSubscription ?? subscriptions.at(0)

  if (subscription === undefined && isInGracePeriod()) {
    return {
      cancelAtPeriodEnd: true,
      createdAt: new Date(),
      currentPeriodEnd: GRACE_PERIOD_END,
      giftDetails: null,
      isGift: false,
      isGracePeriodVirtual: true,
      isVirtual: true,
      status: 'TRIALING' as const,
      stripeCustomerId: '',
      stripePriceId: '',
      stripeSubscriptionId: null,
      tier: SUBSCRIPTION_TIERS.PRO,
      transactionType: 'RECURRING' as const,
    }
  }

  if (subscription === undefined || !isSubscriptionActive(subscription)) {
    return {
      status: null,
      stripePriceId: '',
      tier: SUBSCRIPTION_TIERS.FREE,
    }
  }

  return {
    ...subscription,
    tier: subscription.tier,
  }
}

// A failed card renewal pauses Pro, but the owner has to see it to fix it. Only the owner's own
// dashboard gets this: public profiles, overlays and managers just see a free plan.
const getOwnerSubscription = function getOwnerSubscription(
  subscriptions: SettingsSubscriptionRow[],
) {
  const subscription = getSettingsSubscription(subscriptions)
  const pastDue = subscriptions.find(
    (row) => row.status === 'PAST_DUE' && isLiveStripeSubscription(row),
  )
  return subscription.status === null && pastDue !== undefined
    ? { ...pastDue, tier: SUBSCRIPTION_TIERS.FREE }
    : subscription
}

/** What GET /api/settings answers a signed-in user with. Null when there is no such user. */
export const readDashboardSettings = async (id: string, impersonating: boolean) => {
  const data = await prisma.user.findFirst({
    select: {
      Account: {
        select: {
          providerAccountId: true,
        },
      },
      SteamAccount: {
        select: {
          leaderboard_rank: true,
          mmr: true,
          steam32Id: true,
        },
      },
      beta_tester: true,
      locale: true,
      mmr: true,
      settings: {
        select: {
          key: true,
          value: true,
        },
      },
      steam32Id: true,
      stream_online: true,
      subscription: {
        ...subscriptionRelationQuery,
      },
    },
    where: {
      id,
    },
  })

  if (!data) {
    return null
  }

  if (impersonating) {
    // Filter out obsServerPassword
    data.settings = data.settings.filter((setting) => setting.key !== Settings.obsServerPassword)
  }

  const { subscription: rows, ...userData } = data
  const subscription = impersonating ? getSettingsSubscription(rows) : getOwnerSubscription(rows)

  return { ...userData, subscription }
}

/**
 * The JSON /api/settings would answer, for a dashboard page to send with itself. Takes the session
 * that passed the page's access check. Null leaves the browser to ask, as when the query fails.
 */
export const pageDashboardSettings = async (session: Session): Promise<string | null> => {
  try {
    const own = await withAccountId(session)
    if (!own) {
      return null
    }
    const data = await readDashboardSettings(own.user.id, own.user.isImpersonating)
    // A string, so that dates reach the browser as the strings the API sends.
    return data === null ? null : JSON.stringify(data)
  } catch (error) {
    captureException(error)
    return null
  }
}
