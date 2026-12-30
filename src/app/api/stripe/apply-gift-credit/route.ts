import type { NextRequest } from 'next/server'

import { getServerSession } from '@/lib/api/get-server-session'
import { reportError } from '@/lib/report-error'
import {
  applyGiftCredit,
  createGiftCreditDependencies,
} from '@/lib/stripe/services/gift-credit-service'
import type { GiftCreditResult } from '@/lib/stripe/services/gift-credit-service'

const respond = function respond(result: GiftCreditResult): Response {
  if (result.kind === 'applied') {
    return Response.json({
      creditApplied: result.creditApplied,
      message: 'Successfully applied gift credits to create a new subscription',
      priceId: result.priceId,
      success: true,
    })
  }
  if (result.kind === 'no-credit') {
    return Response.json({
      balance: result.balance,
      message: 'No credit balance available',
      success: false,
    })
  }
  if (result.kind === 'already-active') {
    return Response.json({
      activeSubscription: true,
      message: 'User already has an active subscription',
      success: false,
    })
  }
  if (result.kind === 'no-customer') {
    return Response.json(
      { error: 'No Stripe customer found for this user', success: false },
      { status: 404 },
    )
  }
  return Response.json(
    {
      error: 'Stripe customer associated with this user has been deleted.',
      success: false,
    },
    { status: 404 },
  )
}

/**
 * Lets a signed-in user turn their own gift credit into a subscription. The gift webhook applies
 * credit itself through applyGiftCredit, so this is the manual path from the dashboard.
 */
export const POST = async (request: NextRequest): Promise<Response> => {
  try {
    const session = await getServerSession(request)
    if (!session?.user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (session.user.isImpersonating) {
      return Response.json({ error: 'Unauthorized: Impersonation not allowed' }, { status: 403 })
    }

    const result = await applyGiftCredit(
      { stripeCustomerId: null, userId: session.user.id },
      createGiftCreditDependencies(),
    )
    return respond(result)
  } catch (error) {
    reportError('Error applying gift credit', error)
    return Response.json(
      {
        details: error instanceof Error ? error.message : 'Unknown error',
        error: 'Failed to apply gift credits',
        success: false,
      },
      { status: 500 },
    )
  }
}
