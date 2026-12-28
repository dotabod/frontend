import type { NextApiRequest, NextApiResponse } from 'next'

import { getServerSession } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'
import { isGiftStarted } from '@/lib/gift-started'
import { reportError } from '@/lib/report-error'
import { getSubscription } from '@/lib/server/get-subscription'
import { stripe } from '@/lib/stripe-server'
import { giftEndsAt } from '@/lib/stripe/gift-renewal'

/** Tells a gift recipient when Pro stops if they don't add a payment method. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }
  res.setHeader('Cache-Control', 'private, no-store')

  try {
    const session = await getServerSession(req, res, authOptions)
    if (!session?.user) {
      res.status(401).json({ error: 'Unauthorized' })
      return
    }
    if (session.user.isImpersonating) {
      res.status(403).json({ error: 'Unauthorized' })
      return
    }

    const plan = await getSubscription(session.user.id)
    const subscriptionId = plan?.stripeSubscriptionId ?? ''
    if (plan?.status !== 'ACTIVE' || !subscriptionId.startsWith('sub_') || !isGiftStarted(plan)) {
      res.status(200).json({ endsAt: null })
      return
    }
    const subscription = await stripe.subscriptions.retrieve(subscriptionId, {
      expand: ['customer'],
    })
    res.status(200).json({ endsAt: giftEndsAt(subscription)?.toISOString() ?? null })
  } catch (error) {
    reportError('Could not check gift renewal', error)
    res.status(500).json({ error: 'Could not check gift renewal' })
  }
}
