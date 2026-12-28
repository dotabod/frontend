import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'

import { getServerSessionForAnyStatus } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/db'
import { reportError } from '@/lib/report-error'
import { getSubscription } from '@/lib/server/get-subscription'
import { stripe } from '@/lib/stripe-server'

const portalRequest = z.object({ flow: z.literal('payment_method_update') })

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  try {
    // Subscribers can always reach the portal, so they can cancel whatever their account's status is.
    const session = await getServerSessionForAnyStatus(req, res, authOptions)
    if (session?.user?.isImpersonating === true) {
      res.status(403).json({ message: 'Unauthorized' })
      return
    }
    if (!session?.user) {
      res.status(401).json({ error: 'Unauthorized' })
      return
    }

    // First check current subscription context
    const subscription = await getSubscription(session.user.id)
    let customerId = subscription?.stripeCustomerId ?? ''

    // Fallback to historical records in case the user no longer has
    // An active/trialing row but still has a Stripe customer account
    if (!customerId) {
      const historicalSubscription = await prisma.subscription.findFirst({
        orderBy: { updatedAt: 'desc' },
        select: { stripeCustomerId: true },
        where: {
          stripeCustomerId: { not: null },
          userId: session.user.id,
        },
      })

      customerId = historicalSubscription?.stripeCustomerId ?? ''
    }

    if (!customerId) {
      res.status(400).json({
        code: 'NO_STRIPE_CUSTOMER',
        error: 'No Stripe customer found',
        guidance: 'No active Stripe billing profile found. If you need help, contact support.',
      })
      return
    }

    // Ensure return URL has explicit https:// scheme
    const baseUrl = process.env.NEXTAUTH_URL ?? 'https://dotabod.com'
    const returnUrl = baseUrl.startsWith('http') ? baseUrl : `https://${baseUrl}`

    // Create customer portal session
    const flow = portalRequest.safeParse(req.body).data?.flow
    const portalSession = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${returnUrl}/dashboard/billing`,
      ...(flow !== undefined && { flow_data: { type: flow } }),
    })

    res.status(200).json({ url: portalSession.url })
  } catch (error) {
    reportError('Error creating portal session', error)
    res.status(500).json({
      code: 'PORTAL_SESSION_FAILED',
      error: 'Failed to create Stripe portal session',
      guidance: 'Please try again in a moment. If this keeps happening, contact support.',
    })
  }
}
