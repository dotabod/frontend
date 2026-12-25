import { getCurrentScope } from '@sentry/nextjs'
import { Stripe } from 'stripe'
import { describe, expect, it, vi } from 'vitest'

import { createNodePrismaClient } from '@/lib/db'
import { stripe } from '@/lib/stripe-server'
import { CustomerService } from '@/lib/stripe/services/customer-service'

describe('CustomerService.ensureCustomer', () => {
  it('creates a Stripe customer when user email is missing', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_dummy')
    const tx = createNodePrismaClient()
    vi.spyOn(tx.subscription, 'findFirst').mockResolvedValue(null)
    vi.spyOn(tx.subscription, 'updateMany').mockResolvedValue({ count: 0 })

    const customers: {
      create: (params: Stripe.CustomerCreateParams) => Promise<Pick<Stripe.Customer, 'id'>>
    } = stripe.customers
    const list = vi.spyOn(stripe.customers, 'list').mockRejectedValue(new Error('Email is absent'))
    const create = vi.spyOn(customers, 'create').mockResolvedValue({ id: 'cus_no_email' })
    const service = new CustomerService(tx)

    const customerId = await service.ensureCustomer({
      email: null,
      id: 'user-1',
      name: 'No Email User',
    })

    expect(customerId).toBe('cus_no_email')
    expect(list).not.toHaveBeenCalled()
    expect(create.mock.calls[0][0].email).toBeUndefined()
    expect(create.mock.calls[0][0]).toMatchObject({
      metadata: {
        email: '',
        image: '',
        locale: '',
        name: 'No Email User',
        userId: 'user-1',
      },
    })
  })

  it.each([
    {
      error: new Stripe.errors.StripeInvalidRequestError({
        code: 'resource_missing',
        message: 'No such customer',
        type: 'invalid_request_error',
      }),
      reports: 0,
    },
    { error: new Error('Stripe is down'), reports: 1 },
  ])('replaces a customer it cannot load ($error.message)', async ({ error, reports }) => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_dummy')
    const capture = vi.spyOn(getCurrentScope(), 'captureException').mockReturnValue('event')
    vi.spyOn(console, 'warn').mockReturnValue()
    vi.spyOn(console, 'error').mockReturnValue()
    const tx = createNodePrismaClient()
    vi.spyOn(tx.subscription, 'findFirst').mockResolvedValue({
      cancelAtPeriodEnd: false,
      createdAt: new Date(),
      currentPeriodEnd: null,
      id: 'subscription-id',
      isGift: false,
      metadata: {},
      status: 'ACTIVE',
      stripeCustomerId: 'cus_old',
      stripePriceId: null,
      stripeSubscriptionId: null,
      tier: 'PRO',
      transactionType: 'RECURRING',
      updatedAt: new Date(),
      userId: 'user-1',
    })
    vi.spyOn(stripe.customers, 'retrieve').mockRejectedValue(error)
    const customers: {
      create: () => Promise<Pick<Stripe.Customer, 'id'>>
    } = stripe.customers
    vi.spyOn(customers, 'create').mockResolvedValue({ id: 'cus_new' })

    await expect(new CustomerService(tx).ensureCustomer({ id: 'user-1' })).resolves.toBe('cus_new')
    expect(capture).toHaveBeenCalledTimes(reports)
  })
})

describe('CustomerService.handleCustomerDeleted', () => {
  it("deletes only the deleted customer's plans", async () => {
    const tx = createNodePrismaClient()
    const deleteMany = vi.spyOn(tx.subscription, 'deleteMany').mockResolvedValue({ count: 1 })
    vi.spyOn(tx.subscription, 'findMany').mockResolvedValue([])
    const { webhooks } = new Stripe('sk_test_dummy')
    const secret = 'whsec_test'
    const payload = JSON.stringify({
      data: { object: { id: 'cus_deleted', metadata: { userId: 'user-1' }, object: 'customer' } },
      id: 'evt_deleted',
      object: 'event',
      type: 'customer.deleted',
    })
    const header = webhooks.generateTestHeaderString({ payload, secret })
    const event = webhooks.constructEvent(payload, header, secret)
    if (event.type !== 'customer.deleted') {
      throw new Error('fixture must be a customer.deleted event')
    }

    await expect(
      new CustomerService(tx).handleCustomerDeleted(event.data.object),
    ).resolves.toBeTruthy()

    expect(deleteMany).toHaveBeenCalledExactlyOnceWith({
      where: { stripeCustomerId: 'cus_deleted' },
    })
  })
})
