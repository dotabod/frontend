import { beforeEach, describe, expect, it, vi } from 'vitest'

import { stripe } from '@/lib/stripe-server'
import type { GiftPlan } from '@/lib/stripe/gift-renewal'

import { createApiMocks } from '../api-fixtures'
import {
  activeSubscription,
  apiSession,
  getServerSession,
  subscriptionLookup,
} from '../session-fixture'

const { default: handler } = await import('@/pages/api/stripe/gift-renewal')

const giftPlan = {
  ...activeSubscription(),
  metadata: { isAutoApplied: 'true' },
  stripeSubscriptionId: 'sub_gift',
}

interface PlanOptions {
  balance?: number
  cancel?: boolean
  card?: string
}

const stripePlan = ({ balance = 0, cancel = false, card }: PlanOptions = {}): GiftPlan => ({
  cancel_at_period_end: cancel,
  customer: {
    balance,
    default_source: null,
    invoice_settings: { default_payment_method: card ?? null },
  },
  default_payment_method: null,
  default_source: null,
  items: {
    data: [
      {
        current_period_end: Date.UTC(2027, 0, 15) / 1000,
        price: { recurring: { interval: 'month' }, unit_amount: 600 },
      },
    ],
  },
})

const read = async () => {
  const { req, res } = createApiMocks({ method: 'GET' })
  await handler(req, res)
  return { body: res._getJSONData(), status: res.statusCode }
}

describe('/api/stripe/gift-renewal', () => {
  vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_dummy')
  const lookup = vi.spyOn(subscriptionLookup, 'getSubscription')
  const billing: { retrieve: (id: string) => Promise<GiftPlan> } = stripe.subscriptions
  const retrieve = vi.spyOn(billing, 'retrieve')

  beforeEach(() => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_dummy')
    getServerSession.mockResolvedValue(apiSession())
    lookup.mockResolvedValue(giftPlan)
  })

  it.each([
    { endsAt: '2027-01-15T00:00:00.000Z', name: 'no credit', plan: stripePlan() },
    {
      endsAt: '2027-03-15T00:00:00.000Z',
      name: 'two months of credit',
      plan: stripePlan({ balance: -1250 }),
    },
    { endsAt: null, name: 'a saved card', plan: stripePlan({ card: 'pm_card' }) },
    { endsAt: null, name: 'a planned cancellation', plan: stripePlan({ cancel: true }) },
  ])('returns $endsAt with $name', async ({ endsAt, plan }) => {
    retrieve.mockResolvedValue(plan)
    await expect(read()).resolves.toStrictEqual({ body: { endsAt }, status: 200 })
  })

  it('does not ask Stripe about plans the member bought', async () => {
    lookup.mockResolvedValue({ ...giftPlan, metadata: {} })
    await expect(read()).resolves.toStrictEqual({ body: { endsAt: null }, status: 200 })
    expect(retrieve).not.toHaveBeenCalled()
  })

  it('requires the member to be signed in', async () => {
    getServerSession.mockResolvedValue(null)
    await expect(read()).resolves.toMatchObject({ status: 401 })
  })

  it('keeps billing details from managers', async () => {
    getServerSession.mockResolvedValue(apiSession({ isImpersonating: true }))
    await expect(read()).resolves.toMatchObject({ status: 403 })
  })
})
