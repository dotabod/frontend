import type { NextRequest } from 'next/server'

import { readQuery } from '@/lib/api/request'
import prisma from '@/lib/db'
import { reportError } from '@/lib/report-error'
import { getSubscription } from '@/lib/server/get-subscription'
import { isInGracePeriod, SUBSCRIPTION_TIERS } from '@/utils/subscription'

export const GET = async (request: NextRequest): Promise<Response> => {
  try {
    const { username } = readQuery(request)

    if (username === undefined || username === '' || Array.isArray(username)) {
      return Response.json({ error: 'Username is required' }, { status: 400 })
    }

    const user = await prisma.user.findFirst({
      select: {
        id: true,
      },
      where: {
        bannedAt: null,
        name: username.toLowerCase(),
      },
    })

    if (!user) {
      return Response.json({ error: 'User not found' }, { status: 404 })
    }

    const subscription = await getSubscription(user.id)

    const inGracePeriod = isInGracePeriod()

    // Determine if the user has an actual paid subscription or lifetime plan
    const hasPaidOrLifetime = Boolean(
      subscription &&
      (subscription.stripeSubscriptionId ?? subscription.transactionType === 'LIFETIME'),
    )

    // User is on grace period Pro if we're in grace period and they don't have a paid plan
    const isGracePeriodPro = inGracePeriod && !hasPaidOrLifetime

    // Public profile badges only. Account and entitlement checks always read live data.
    const headers = new Headers()
    if (request.method === 'GET') {
      headers.set('Cache-Control', 'public, s-maxage=15')
    }
    if (!subscription) {
      return Response.json(
        {
          inGracePeriod,
          isGracePeriodPro: false,
          isLifetime: false,
          isPro: false,
          status: null,
          tier: SUBSCRIPTION_TIERS.FREE,
        },
        { headers },
      )
    }

    return Response.json(
      {
        inGracePeriod,
        isGracePeriodPro,
        isLifetime: subscription.transactionType === 'LIFETIME',
        isPro: subscription.tier === SUBSCRIPTION_TIERS.PRO,
        status: subscription.status,
        tier: subscription.tier,
      },
      { headers },
    )
  } catch (error) {
    reportError('Error in subscription by username route', error)
    return Response.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
