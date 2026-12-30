import { Prisma } from '@prisma/client'
import { captureException } from '@sentry/nextjs'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { getServerSession } from '@/lib/api/get-server-session'
import { readBody, readQuery } from '@/lib/api/request'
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
const privateHeaders = { 'Cache-Control': 'private, no-store' }

const sendProfile = async (username: string) => {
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
      bannedAt: null,
      name: username.toLowerCase(),
    },
  })

  if (!data) {
    return Response.json({})
  }

  const { Account, subscription: rows, ...userData } = data
  const subscription = getSettingsSubscription(rows)

  // Never put billing identifiers, metadata or gift details in the shared profile cache.
  return Response.json(
    {
      ...userData,
      subscription: { status: subscription.status, tier: subscription.tier },
      twitchId: Account?.providerAccountId ?? null,
    },
    { headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=120' } },
  )
}

const sendOverlay = async (userId: string) => {
  const overlay = await readOverlaySettings(userId)
  if (overlay === undefined) {
    return Response.json({ message: userNotFound }, { headers: privateHeaders, status: 404 })
  }
  const { subscription: rows, ...settings } = overlay
  const subscription = getSettingsSubscription(rows)
  return Response.json(
    {
      ...settings,
      subscription: {
        status: subscription.status,
        tier: subscription.tier,
        transactionType:
          'transactionType' in subscription ? subscription.transactionType : undefined,
      },
    },
    { headers: privateHeaders },
  )
}

const sendDashboard = async (id: string, impersonating: boolean) => {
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
    return Response.json({ message: userNotFound }, { headers: privateHeaders, status: 404 })
  }

  if (impersonating) {
    // Filter out obsServerPassword
    data.settings = data.settings.filter((setting) => setting.key !== Settings.obsServerPassword)
  }

  const { subscription: rows, ...userData } = data
  const subscription = impersonating ? getSettingsSubscription(rows) : getOwnerSubscription(rows)

  return Response.json(
    {
      ...userData,
      subscription,
    },
    { headers: privateHeaders },
  )
}

const createSetting = async (request: NextRequest, userId: string, impersonating: boolean) => {
  try {
    const payload = await readBody(request)
    if (payload.error) {
      return payload.error
    }
    const parsedBody: unknown = JSON.parse(String(payload.body))

    const keyValidation = z.object({ key: settingKeySchema }).safeParse(parsedBody)
    if (!keyValidation.success) {
      return Response.json({ error: 'Invalid setting key' }, { status: 422 })
    }

    // Get user's subscription
    const subscription = await getSubscription(userId)
    const validKey = keyValidation.data.key
    const schema = dynamicSettingSchema(validKey, subscription)

    try {
      const validatedBody = schema.parse(parsedBody)

      if (impersonating && validatedBody.key === Settings.obsServerPassword) {
        return Response.json({ message: 'Forbidden' }, { status: 403 })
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

      return Response.json(post)
    } catch (error) {
      if (error instanceof z.ZodError) {
        // Check if error is related to subscription access
        const subscriptionError = error.issues.find(
          (e) => e.message === 'Your subscription tier does not have access to this feature',
        )
        if (subscriptionError) {
          return Response.json(
            {
              error: 'Subscription tier does not have access to this feature',
              requiredTier: FEATURE_TIERS[validKey],
            },
            { status: 403 },
          )
        }
        return Response.json(error.issues, { status: 422 })
      }
      throw error
    }
  } catch (error) {
    captureException(error)
    console.error('Error creating setting:', error)
    return new Response(null, { status: 500 })
  }
}

const ambiguousQuery = () =>
  Response.json({ message: 'Expected one overlay id or username' }, { status: 400 })

export const GET = async (request: NextRequest): Promise<Response> => {
  const { id, username } = readQuery(request)
  if (Array.isArray(id) || Array.isArray(username)) {
    return ambiguousQuery()
  }

  // The two public reads do not depend on a viewer session or rotate a viewer cookie.
  if (username !== undefined && username !== '') {
    try {
      return await sendProfile(username)
    } catch (error) {
      captureException(error)
      return Response.json({ error: userNotFound }, { status: 404 })
    }
  }
  if (id !== undefined && id !== '') {
    try {
      return await sendOverlay(id)
    } catch (error) {
      captureException(error)
      return new Response(null, { headers: privateHeaders, status: 500 })
    }
  }

  const session = await getServerSession(request)
  if (!session || session.user.id === '') {
    return Response.json({ message: 'Unauthorized' }, { headers: privateHeaders, status: 403 })
  }

  try {
    return await sendDashboard(session.user.id, session.user.isImpersonating)
  } catch (error) {
    captureException(error)
    return new Response(null, { headers: privateHeaders, status: 500 })
  }
}

export const POST = async (request: NextRequest): Promise<Response> => {
  const { id, username } = readQuery(request)
  if (Array.isArray(id) || Array.isArray(username)) {
    return ambiguousQuery()
  }

  const session = await getServerSession(request)
  if (!session || session.user.id === '') {
    return Response.json({ message: 'Unauthorized' }, { status: 403 })
  }

  return await createSetting(request, session.user.id, session.user.isImpersonating)
}
