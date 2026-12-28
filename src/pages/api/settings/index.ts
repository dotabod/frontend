import { Prisma } from '@prisma/client'
import { captureException } from '@sentry/nextjs'
import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'

import { withMethods } from '@/lib/api-middlewares/with-methods'
import { getServerSession } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/db'
import { Settings } from '@/lib/default-settings'
import { getSubscription } from '@/lib/server/get-subscription'
import { readOverlaySettings } from '@/lib/server/overlay-settings'
import { isLiveStripeSubscription } from '@/lib/stripe/live-subscription'
import { dynamicSettingSchema, settingKeySchema } from '@/lib/validations/setting'
import {
  FEATURE_TIERS,
  GRACE_PERIOD_END,
  isInGracePeriod,
  isSubscriptionActive,
  SUBSCRIPTION_TIERS,
} from '@/utils/subscription'

const subscriptionRelationQuery = {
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

const getSettingsSubscription = function getSettingsSubscription<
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

const userNotFound = 'User not found'

const sendProfile = async (username: string, res: NextApiResponse) => {
  // Use findFirst instead of findFirstOrThrow to handle not found cases gracefully
  const data = await prisma.user.findFirst({
    select: {
      Account: {
        select: {
          providerAccountId: true,
        },
      },
      createdAt: true,
      displayName: true,
      image: true,
      name: true,
      settings: {
        select: {
          key: true,
          value: true,
        },
        where: {
          key: {
            startsWith: 'command',
          },
        },
      },
      stream_online: true,
      subscription: {
        ...subscriptionRelationQuery,
        select: { status: true, stripeSubscriptionId: true, tier: true },
      },
    },
    where: {
      name: username.toLowerCase(),
    },
  })

  if (!data) {
    res.json({})
    return
  }

  const { Account, subscription: rows, ...userData } = data
  const subscription = getSettingsSubscription(rows)

  // Never put billing identifiers, metadata or gift details in the shared profile cache.
  res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=120')
  res.json({
    ...userData,
    subscription: { status: subscription.status, tier: subscription.tier },
    twitchId: Account?.providerAccountId ?? null,
  })
}

const sendOverlay = async (userId: string, res: NextApiResponse) => {
  const overlay = await readOverlaySettings(userId)
  if (overlay === undefined) {
    res.status(404).json({ message: userNotFound })
    return
  }
  const { subscription: rows, ...settings } = overlay
  const subscription = getSettingsSubscription(rows)
  res.json({
    ...settings,
    subscription: {
      status: subscription.status,
      tier: subscription.tier,
      transactionType: 'transactionType' in subscription ? subscription.transactionType : undefined,
    },
  })
}

const sendDashboard = async (id: string, impersonating: boolean, res: NextApiResponse) => {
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
    res.status(404).json({ message: userNotFound })
    return
  }

  if (impersonating) {
    // Filter out obsServerPassword
    data.settings = data.settings.filter((setting) => setting.key !== Settings.obsServerPassword)
  }

  const { subscription: rows, ...userData } = data
  const subscription = impersonating ? getSettingsSubscription(rows) : getOwnerSubscription(rows)

  res.json({
    ...userData,
    subscription,
  })
}

const createSetting = async (
  req: NextApiRequest,
  res: NextApiResponse,
  userId: string,
  impersonating: boolean,
) => {
  try {
    const parsedBody: unknown = JSON.parse(String(req.body))

    const keyValidation = z.object({ key: settingKeySchema }).safeParse(parsedBody)
    if (!keyValidation.success) {
      res.status(422).json({ error: 'Invalid setting key' })
      return
    }

    // Get user's subscription
    const subscription = await getSubscription(userId)
    const validKey = keyValidation.data.key
    const schema = dynamicSettingSchema(validKey, subscription)

    try {
      const validatedBody = schema.parse(parsedBody)

      if (impersonating && validatedBody.key === Settings.obsServerPassword) {
        res.status(403).json({ message: 'Forbidden' })
        return
      }

      const settingValue = validatedBody.value === null ? Prisma.JsonNull : validatedBody.value

      const post = await prisma.setting.create({
        data: {
          key: validatedBody.key,
          userId,
          value: settingValue,
        },
        select: {
          id: true,
        },
      })

      res.json(post)
    } catch (error) {
      if (error instanceof z.ZodError) {
        // Check if error is related to subscription access
        const subscriptionError = error.issues.find(
          (e) => e.message === 'Your subscription tier does not have access to this feature',
        )
        if (subscriptionError) {
          res.status(403).json({
            error: 'Subscription tier does not have access to this feature',
            requiredTier: FEATURE_TIERS[validKey],
          })
          return
        }
        res.status(422).json(error.issues)
        return
      }
      throw error
    }
  } catch (error) {
    captureException(error)
    console.error('Error creating setting:', error)
    res.status(500).end()
  }
}

const handler = async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { id, username } = req.query
  if (Array.isArray(id) || Array.isArray(username)) {
    res.status(400).json({ message: 'Expected one overlay id or username' })
    return
  }

  // The two public reads do not depend on a viewer session or rotate a viewer cookie.
  if (req.method === 'GET' && username !== undefined && username !== '') {
    try {
      await sendProfile(username, res)
    } catch (error) {
      captureException(error)
      res.status(404).json({ error: userNotFound })
    }
    return
  }
  if (req.method === 'GET') {
    res.setHeader('Cache-Control', 'private, no-store')
    if (id !== undefined && id !== '') {
      try {
        await sendOverlay(id, res)
      } catch (error) {
        captureException(error)
        res.status(500).end()
      }
      return
    }
  }
  const session = await getServerSession(req, res, authOptions)
  if (!session || session.user.id === '') {
    res.status(403).json({ message: 'Unauthorized' })
    return
  }

  if (req.method === 'GET') {
    try {
      await sendDashboard(session.user.id, session.user.isImpersonating, res)
    } catch (error) {
      captureException(error)
      res.status(500).end()
    }
    return
  }

  if (req.method === 'POST') {
    await createSetting(req, res, session.user.id, session.user.isImpersonating)
  }
}

export default withMethods(['GET', 'POST'], handler)
