import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'

import { getServerSession } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/db'
import { featureFlags } from '@/lib/feature-flags'
import { paidTimeLeft } from '@/lib/paid-time-left'
import { createPaypalApproval } from '@/lib/paypal-checkout'
import { reportError } from '@/lib/report-error'

// Dedicated PayPal checkout endpoint. Intentionally does NOT import stripe-server
// So PayPal works without Stripe credentials (fully decoupled).
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  if (!featureFlags.enablePaypalPayments) {
    res.status(403).json({ error: 'PayPal payments are not enabled' })
    return
  }

  try {
    const session = await getServerSession(req, res, authOptions)
    if (!session?.user) {
      res.status(401).json({ error: 'Unauthorized' })
      return
    }
    if (session.user.isImpersonating) {
      res.status(403).json({ error: 'Unauthorized: Impersonation not allowed' })
      return
    }

    const body = z
      .object({ period: z.enum(['monthly', 'annual', 'lifetime']) })
      .safeParse(await req.body)
    if (!body.success) {
      res.status(400).json({ error: 'Valid period is required' })
      return
    }

    if (body.data.period !== 'lifetime') {
      const plans = await prisma.subscription.findMany({
        select: {
          cancelAtPeriodEnd: true,
          currentPeriodEnd: true,
          status: true,
          stripeSubscriptionId: true,
        },
        where: { stripeSubscriptionId: { startsWith: 'paypal_' }, userId: session.user.id },
      })
      if (plans.some((plan) => paidTimeLeft(plan) !== null)) {
        res.status(409).json({ error: 'Your canceled PayPal plan still has paid time left' })
        return
      }
    }

    const url = await createPaypalApproval({
      email: session.user.email ?? undefined,
      period: body.data.period,
      userId: session.user.id,
    })

    res.status(200).json({ url })
  } catch (error) {
    reportError('PayPal checkout creation failed', error)
    res.status(500).json({ error: 'Failed to create PayPal checkout' })
  }
}
