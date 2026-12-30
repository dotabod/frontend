import type { NextRequest } from 'next/server'

import { getServerSession } from '@/lib/api/get-server-session'
import { isGiftStarted } from '@/lib/gift-started'
import { reportError } from '@/lib/report-error'
import { getSubscription } from '@/lib/server/get-subscription'
import { stripe } from '@/lib/stripe-server'
import { giftEndsAt } from '@/lib/stripe/gift-renewal'

const headers = { 'Cache-Control': 'private, no-store' }

/** Tells a gift recipient when Pro stops if they don't add a payment method. */
export const GET = async (request: NextRequest): Promise<Response> => {
  try {
    const session = await getServerSession(request)
    if (!session?.user) {
      return Response.json({ error: 'Unauthorized' }, { headers, status: 401 })
    }
    if (session.user.isImpersonating) {
      return Response.json({ error: 'Unauthorized' }, { headers, status: 403 })
    }

    const plan = await getSubscription(session.user.id)
    const subscriptionId = plan?.stripeSubscriptionId ?? ''
    if (plan?.status !== 'ACTIVE' || !subscriptionId.startsWith('sub_') || !isGiftStarted(plan)) {
      return Response.json({ endsAt: null }, { headers })
    }
    const subscription = await stripe.subscriptions.retrieve(subscriptionId, {
      expand: ['customer'],
    })
    return Response.json({ endsAt: giftEndsAt(subscription)?.toISOString() ?? null }, { headers })
  } catch (error) {
    reportError('Could not check gift renewal', error)
    return Response.json({ error: 'Could not check gift renewal' }, { headers, status: 500 })
  }
}
