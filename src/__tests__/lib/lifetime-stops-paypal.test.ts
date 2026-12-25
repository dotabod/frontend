import type { PayPalOrder, Prisma, Subscription } from '@prisma/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import prisma, { createNodePrismaClient } from '@/lib/db'
import { completeLifetimeOrder } from '@/lib/paypal-subscriptions'
import { stripe } from '@/lib/stripe-server'
import { cancelForLifetimeUpgrade } from '@/lib/stripe/utils/subscription-utils'

const now = new Date('2026-11-18T12:00:00.000Z')
const paypalPlan: Subscription = {
  cancelAtPeriodEnd: false,
  createdAt: now,
  currentPeriodEnd: new Date('2026-12-01T10:00:00.000Z'),
  id: 'plan-1',
  isGift: false,
  metadata: { paymentProvider: 'paypal' },
  status: 'ACTIVE',
  stripeCustomerId: null,
  stripePriceId: 'price_monthly',
  stripeSubscriptionId: 'paypal_I-1',
  tier: 'PRO',
  transactionType: 'RECURRING',
  updatedAt: now,
  userId: 'user-1',
}
const order: PayPalOrder = {
  amount: 99,
  captureId: null,
  createdAt: now,
  currency: 'usd',
  id: 'order-1',
  lastWebhookAt: null,
  metadata: {},
  payerId: null,
  paypalOrderId: 'ORDER-1',
  status: 'CREATED',
  updatedAt: now,
  userId: 'user-1',
}

describe('buying lifetime with an active PayPal plan', () => {
  const tx = createNodePrismaClient()
  const requests: string[] = []
  const plans: { update: (args: Prisma.SubscriptionUpdateArgs) => Promise<{ id: string }> } =
    tx.subscription
  const update = vi.spyOn(plans, 'update')
  const paypalReplies = (cancelStatus: number) => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
        const { method, url } = new Request(input, init)
        const { pathname } = new URL(url)
        if (pathname === '/v1/oauth2/token') {
          return await Promise.resolve(Response.json({ access_token: 'token' }))
        }
        requests.push(`${method} ${pathname}`)
        return await Promise.resolve(
          cancelStatus === 204
            ? new Response(null, { status: 204 })
            : Response.json({ name: 'INTERNAL_SERVER_ERROR' }, { status: cancelStatus }),
        )
      }),
    )
  }

  beforeEach(() => {
    requests.length = 0
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_dummy')
    vi.stubEnv('PAYPAL_API_BASE', 'https://paypal.test')
    vi.stubEnv('PAYPAL_CLIENT_ID', 'client')
    vi.stubEnv('PAYPAL_CLIENT_SECRET', 'secret')
    vi.spyOn(console, 'error').mockReturnValue()
    vi.spyOn(prisma, '$transaction').mockImplementation(async (run) => await run(tx))
    vi.spyOn(tx.subscription, 'findMany').mockResolvedValue([paypalPlan])
    vi.spyOn(prisma.subscription, 'findMany').mockResolvedValue([paypalPlan])
    vi.spyOn(tx.subscription, 'findFirst').mockResolvedValue(null)
    vi.spyOn(tx.subscription, 'create').mockResolvedValue(paypalPlan)
    vi.spyOn(tx, '$executeRaw').mockResolvedValue(0)
    vi.spyOn(tx.payPalOrder, 'findUnique').mockResolvedValue(order)
    vi.spyOn(tx.payPalOrder, 'update').mockResolvedValue(order)
    vi.spyOn(prisma.subscription, 'updateMany').mockResolvedValue({ count: 1 })
    update.mockResolvedValue({ id: 'plan-1' })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('cancels the PayPal plan at PayPal, not at Stripe', async () => {
    paypalReplies(204)
    const cancelAtStripe = vi
      .spyOn(stripe.subscriptions, 'cancel')
      .mockRejectedValue(new Error('No such subscription'))

    await cancelForLifetimeUpgrade('user-1', tx)

    expect(requests).toStrictEqual(['POST /v1/billing/subscriptions/I-1/cancel'])
    expect(cancelAtStripe).not.toHaveBeenCalled()
    expect(update.mock.calls[0]?.[0].data).toMatchObject({ status: 'CANCELED' })
  })

  it('keeps the plan on record when PayPal could not cancel it', async () => {
    paypalReplies(500)
    vi.spyOn(stripe.subscriptions, 'cancel').mockRejectedValue(new Error('No such subscription'))

    await cancelForLifetimeUpgrade('user-1', tx)

    expect(update).not.toHaveBeenCalled()
  })

  it.each([
    { canceled: 1, status: 204 },
    { canceled: 0, status: 500 },
  ])(
    'also stops it after a PayPal lifetime purchase (reply $status)',
    async ({ canceled, status }) => {
      paypalReplies(status)
      const cancelPlans = vi.spyOn(prisma.subscription, 'updateMany')
      const findPlans = vi.spyOn(prisma.subscription, 'findMany')

      await completeLifetimeOrder(order, {
        captureId: 'CAP-1',
        orderId: 'ORDER-1',
        payerId: null,
        status: 'COMPLETED',
      })

      expect(requests).toStrictEqual(['POST /v1/billing/subscriptions/I-1/cancel'])
      expect(cancelPlans).toHaveBeenCalledTimes(canceled)
      expect(findPlans.mock.calls[0]?.[0]?.where?.user).toStrictEqual({
        subscription: { some: { status: 'ACTIVE', transactionType: 'LIFETIME' } },
      })
    },
  )
})
