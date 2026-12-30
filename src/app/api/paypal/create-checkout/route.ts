import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { getServerSession } from '@/lib/api/get-server-session'
import { readBody } from '@/lib/api/request'
import prisma from '@/lib/db'
import { featureFlags } from '@/lib/feature-flags'
import { paidTimeLeft } from '@/lib/paid-time-left'
import { createPaypalApproval } from '@/lib/paypal-checkout'
import { reportError } from '@/lib/report-error'

// Dedicated PayPal checkout endpoint. Intentionally does NOT import stripe-server
// So PayPal works without Stripe credentials (fully decoupled).
export const POST = async (request: NextRequest): Promise<Response> => {
  if (!featureFlags.enablePaypalPayments) {
    return Response.json({ error: 'PayPal payments are not enabled' }, { status: 403 })
  }

  try {
    const session = await getServerSession(request)
    if (!session?.user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (session.user.isImpersonating) {
      return Response.json({ error: 'Unauthorized: Impersonation not allowed' }, { status: 403 })
    }

    const payload = await readBody(request)
    if (payload.error) {
      return payload.error
    }
    const body = z
      .object({ period: z.enum(['monthly', 'annual', 'lifetime']) })
      .safeParse(payload.body)
    if (!body.success) {
      return Response.json({ error: 'Valid period is required' }, { status: 400 })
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
        return Response.json(
          { error: 'Your canceled PayPal plan still has paid time left' },
          { status: 409 },
        )
      }
    }

    const url = await createPaypalApproval({
      email: session.user.email ?? undefined,
      period: body.data.period,
      userId: session.user.id,
    })

    return Response.json({ url })
  } catch (error) {
    reportError('PayPal checkout creation failed', error)
    return Response.json({ error: 'Failed to create PayPal checkout' }, { status: 500 })
  }
}
