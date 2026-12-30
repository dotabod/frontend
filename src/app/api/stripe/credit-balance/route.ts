import type { NextRequest } from 'next/server'
import type Stripe from 'stripe'

import { getServerSession } from '@/lib/api/get-server-session'
import prisma from '@/lib/db'
import { reportError } from '@/lib/report-error'
import { getSubscription } from '@/lib/server/get-subscription'
import { stripe } from '@/lib/stripe-server'

const headers = { 'Cache-Control': 'private, max-age=30, stale-while-revalidate=60' }

/**
 * API endpoint to fetch a user's credit balance from Stripe
 *
 * @returns {Object} The user's credit balance
 * @returns {number} balance - The credit balance in cents (negative value = available credit)
 * @returns {string} formatted - The formatted balance as a string
 */
export const GET = async (request: NextRequest): Promise<Response> => {
  try {
    const session = await getServerSession(request)

    // Prevent impersonation for security
    if (session?.user?.isImpersonating === true) {
      return Response.json({ message: 'Unauthorized' }, { headers, status: 403 })
    }

    if (!session?.user || !session.user.id) {
      return Response.json({ error: 'Unauthorized' }, { headers, status: 401 })
    }

    // Try to find customer ID from subscription first
    const subscription = await getSubscription(session.user.id)
    let customerId = subscription?.stripeCustomerId ?? ''

    // If no customer ID from subscription, check if user has any previous subscriptions with a customer ID
    if (!customerId) {
      const subscriptionWithCustomerId = await prisma.subscription.findFirst({
        select: { stripeCustomerId: true },
        where: {
          stripeCustomerId: { not: null },
          userId: session.user.id,
        },
      })

      customerId = subscriptionWithCustomerId?.stripeCustomerId ?? ''
    }

    // If no customer ID exists anywhere, return 0 balance
    if (!customerId) {
      return Response.json(
        {
          balance: 0,
          formatted: '$0.00',
        },
        { headers },
      )
    }

    // Retrieve the customer from Stripe to get their balance
    let typedCustomer: Stripe.Customer | null = null
    let balance = 0

    try {
      const customer = await stripe.customers.retrieve(customerId)
      if (customer.deleted) {
        return Response.json(
          {
            balance: 0,
            formatted: '$0.00',
          },
          { headers },
        )
      }

      // Get the customer's balance (negative value = available credit)
      typedCustomer = customer
      balance = typedCustomer.balance || 0
    } catch (stripeError) {
      reportError('Stripe customer retrieval error', stripeError)
      // If the customer doesn't exist or there's a mode mismatch, return zero balance
      return Response.json(
        {
          balance: 0,
          formatted: '$0.00',
        },
        { headers },
      )
    }

    // Format the balance for display
    // The balance is in cents, and negative values represent credits
    const hasCredit = balance < 0
    const absBalance = Math.abs(balance)
    const formatted = `$${(absBalance / 100).toFixed(2)}`

    const response = {
      // Return positive value for credit
      balance: hasCredit ? Math.abs(balance) : 0,
      formatted: hasCredit ? formatted : '$0.00',
    }
    return Response.json(response, { headers })
  } catch (error) {
    reportError('Error fetching credit balance', error)
    return Response.json({ error: 'Failed to fetch credit balance' }, { headers, status: 500 })
  }
}
