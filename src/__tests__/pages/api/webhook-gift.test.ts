import type { Prisma, Subscription } from '@prisma/client'
import type Stripe from 'stripe'
import { describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'
import { stripe } from '@/lib/stripe-server'

import { configureWebhook, postEvent, webhookTransaction } from './stripe/webhook-fixtures'

describe('Stripe subscriptions after gifts', () => {
  it('records a new paid subscription separately from an existing gift for the same customer', async () => {
    configureWebhook()
    webhookTransaction()
    vi.spyOn(prisma, '$executeRaw').mockResolvedValue(0)
    const customers: {
      retrieve: (id: string) => Promise<Pick<Stripe.Customer, 'metadata'> | Stripe.DeletedCustomer>
    } = stripe.customers
    const subscriptions: {
      findFirst: (
        args: Prisma.SubscriptionFindFirstArgs,
      ) => Promise<Pick<Subscription, 'userId'> | null>
      create: (args: Prisma.SubscriptionCreateArgs) => Promise<Pick<Subscription, 'id'>>
    } = prisma.subscription
    vi.spyOn(customers, 'retrieve').mockResolvedValue({ metadata: { userId: 'user-123' } })
    const lookup = vi
      .spyOn(subscriptions, 'findFirst')
      .mockResolvedValueOnce({ userId: 'user-123' })
      .mockResolvedValue(null)
    vi.spyOn(prisma.subscription, 'findMany').mockResolvedValue([])
    const update = vi
      .spyOn(prisma.subscription, 'update')
      .mockRejectedValue(new Error('Gift must be preserved'))
    const create = vi.spyOn(subscriptions, 'create').mockResolvedValue({ id: 'new-sub' })
    const res = await postEvent('customer.subscription.created', {
      cancel_at_period_end: false,
      customer: 'cus_123',
      id: 'sub_test',
      items: { data: [{ current_period_end: 1_800_000_000, price: { id: 'price_test' } }] },
      metadata: {},
      status: 'active',
    })
    expect(res.statusCode).toBe(200)
    expect(lookup.mock.calls).toStrictEqual([
      [{ select: { userId: true }, where: { stripeCustomerId: 'cus_123' } }],
      [{ where: { stripeSubscriptionId: 'sub_test' } }],
    ])
    expect(update).not.toHaveBeenCalled()
    expect(create.mock.calls[0][0].data).toMatchObject({
      status: 'ACTIVE',
      stripeCustomerId: 'cus_123',
      stripeSubscriptionId: 'sub_test',
      transactionType: 'RECURRING',
      userId: 'user-123',
    })
  })
})
