import type { Subscription } from '@prisma/client'
import type Stripe from 'stripe'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import prisma from '@/lib/db'
import { featureFlags } from '@/lib/feature-flags'
import { stripe } from '@/lib/stripe-server'
import type { CustomerMatch } from '@/lib/stripe/holiday-offer-service'

import { createApiMocks } from '../api-fixtures'
import { configureCheckout, createInvoice, finalizeInvoice, saveInvoice } from './checkout-fixture'

const { apiSession, getServerSession, subscriptionLookup } = await import('../session-fixture')
const { default: handler } = await import('@/pages/api/stripe/create-checkout')
const checkoutResponseSchema = z.object({ url: z.url() })
const session = apiSession({
  email: 'user@example.com',
  id: 'user_1',
  image: '',
  isImpersonating: false,
  locale: 'en',
  name: 'Test User',
  twitchId: 'twitch_1',
})
const buildReq = (body?: { paymentMethod?: string; priceId?: string }) =>
  createApiMocks({
    body: body ?? { priceId: 'price_mo' },
    headers: { referer: 'https://dotabod.com/dashboard/billing' },
    method: 'POST',
  })

const plans: {
  findFirst: () => Promise<Pick<Subscription, 'stripeCustomerId'> | null>
  findMany: () => Promise<
    (Pick<Subscription, 'status' | 'stripeSubscriptionId'> & {
      cancelAtPeriodEnd?: boolean
      currentPeriodEnd?: Date | null
    })[]
  >
} = prisma.subscription
const {
  customers,
  invoices,
  invoiceItems,
}: {
  customers: {
    list: (params: Stripe.CustomerListParams) => Promise<CustomerMatch>
    retrieve: (id: string) => Promise<Pick<Stripe.Customer, 'id'>>
  }
  invoices: {
    create: (params: Stripe.InvoiceCreateParams) => Promise<Pick<Stripe.Invoice, 'id'>>
    update: (id: string, params: Stripe.InvoiceUpdateParams) => Promise<Partial<Stripe.Invoice>>
  }
  invoiceItems: {
    create: (params: Stripe.InvoiceItemCreateParams) => Promise<Partial<Stripe.InvoiceItem>>
  }
} = stripe
const sessions: {
  create: (
    params: Stripe.Checkout.SessionCreateParams,
  ) => Promise<Pick<Stripe.Checkout.Session, 'url'>>
} = stripe.checkout.sessions
const customerPlans: {
  list: (
    params: Stripe.SubscriptionListParams,
  ) => Promise<{ data: Pick<Stripe.Subscription, 'id'>[] }>
} = stripe.subscriptions
type CheckoutPrice = Partial<
  Pick<Stripe.Price, 'active' | 'currency' | 'id' | 'product' | 'type' | 'unit_amount'>
> & { recurring?: Pick<Stripe.Price.Recurring, 'interval' | 'interval_count'> | null }
const prices: { retrieve: (id: string) => Promise<CheckoutPrice> } = stripe.prices

const getSubscription = vi.spyOn(subscriptionLookup, 'getSubscription')
const transaction = vi.spyOn(prisma, '$transaction')
const findCustomer = vi.spyOn(plans, 'findFirst')
const findPlans = vi.spyOn(plans, 'findMany')
const listCustomers = vi.spyOn(customers, 'list')
const retrieveCustomer = vi.spyOn(customers, 'retrieve')
const retrievePrice = vi.spyOn(prices, 'retrieve')
const listSubscriptions = vi.spyOn(customerPlans, 'list')
const newInvoice = vi.spyOn(invoices, 'create')
const addInvoiceItem = vi.spyOn(invoiceItems, 'create')
const updateInvoice = vi.spyOn(invoices, 'update')
const createSession = vi.spyOn(sessions, 'create')

const transactionClosed = vi.fn<() => void>()

describe('POST /api/stripe/create-checkout', () => {
  beforeEach(() => {
    configureCheckout()
    transaction.mockImplementation(async (operation) => {
      const result = await operation(prisma)
      transactionClosed()
      return result
    })
    findCustomer.mockResolvedValue(null)
    vi.spyOn(prisma.subscription, 'updateMany').mockResolvedValue({ count: 0 })
    vi.spyOn(stripe.customers, 'create').mockRejectedValue(
      new Error('Unexpected Stripe customer creation'),
    )
    createSession.mockRejectedValue(new Error('Unexpected checkout'))
    newInvoice.mockRejectedValue(new Error('Unexpected invoice'))
    createInvoice.mockRejectedValue(new Error('Unexpected NOWPayments request'))
    saveInvoice.mockRejectedValue(new Error('Unexpected invoice write'))
    getServerSession.mockResolvedValue(session)
    getSubscription.mockResolvedValue(null)
    findPlans.mockResolvedValue([])
    listCustomers.mockResolvedValue({
      data: [{ balance: 0, id: 'cus_1', metadata: {} }],
      has_more: false,
    })
    retrieveCustomer.mockResolvedValue({ id: 'cus_1' })
    retrievePrice.mockResolvedValue({
      active: true,
      currency: 'usd',
      id: 'price_mo',
      product: 'prod_1',
      recurring: { interval: 'month', interval_count: 1 },
      type: 'recurring',
      unit_amount: 1300,
    })
    listSubscriptions.mockResolvedValue({ data: [] })
  })

  afterEach(() => {
    featureFlags.enableCryptoPayments = true
  })

  describe('connection pool deadlock regression', () => {
    // With a one-connection pool, a second Prisma write before the transaction closes deadlocks.
    it('creates the Stripe invoice, contacts NOWPayments and saves the invoice after the transaction closes', async () => {
      newInvoice.mockResolvedValue({ id: 'in_1' })
      addInvoiceItem.mockResolvedValue({})
      finalizeInvoice.mockResolvedValue({
        amount_remaining: 1300,
        currency: 'usd',
        customer: 'cus_1',
        id: 'in_1',
      })
      updateInvoice.mockResolvedValue({})
      createInvoice.mockResolvedValue({
        id: 9001,
        invoice_url: 'https://nowpayments.io/payment/?iid=9001',
      })
      saveInvoice.mockResolvedValue({})
      const { req, res } = buildReq({ paymentMethod: 'crypto', priceId: 'price_mo' })
      await handler(req, res)

      expect(res._getStatusCode()).toBe(200)
      expect(transactionClosed).toHaveBeenCalledOnce()
      expect(newInvoice).toHaveBeenCalledAfter(transactionClosed)
      expect(createInvoice).toHaveBeenCalledAfter(transactionClosed)
      expect(saveInvoice).toHaveBeenCalledAfter(transactionClosed)
    })

    it('releases the database connection before looking up a customer in Stripe', async () => {
      createSession.mockResolvedValue({ url: 'https://checkout.stripe.com/x' })
      const { req, res } = buildReq()
      await handler(req, res)

      expect(res._getStatusCode()).toBe(200)
      expect(listCustomers).toHaveBeenCalledAfter(transactionClosed)
      expect(listSubscriptions).toHaveBeenCalledAfter(transactionClosed)
    })

    it('checks an existing Stripe customer only after releasing the database connection', async () => {
      findCustomer.mockResolvedValue({ stripeCustomerId: 'cus_returning' })
      createSession.mockResolvedValue({ url: 'https://checkout.stripe.com/x' })
      const { req, res } = buildReq()
      await handler(req, res)

      expect(res._getStatusCode()).toBe(200)
      expect(retrieveCustomer).toHaveBeenCalledAfter(transactionClosed)
      expect(retrieveCustomer).toHaveBeenCalledExactlyOnceWith('cus_returning')
    })

    it('creates the Stripe checkout session after the transaction closes', async () => {
      createSession.mockResolvedValue({ url: 'https://checkout.stripe.com/x' })
      const { req, res } = buildReq()
      await handler(req, res)

      expect(res._getStatusCode()).toBe(200)
      expect(transactionClosed).toHaveBeenCalledOnce()
      expect(createSession).toHaveBeenCalledAfter(transactionClosed)
    })
  })

  describe('happy paths', () => {
    it('returns the NOWPayments hosted invoice URL for a crypto checkout', async () => {
      newInvoice.mockResolvedValue({ id: 'in_2' })
      addInvoiceItem.mockResolvedValue({})
      finalizeInvoice.mockResolvedValue({
        amount_remaining: 1300,
        currency: 'usd',
        customer: 'cus_1',
        id: 'in_2',
      })
      updateInvoice.mockResolvedValue({})
      createInvoice.mockResolvedValue({
        id: 7777,
        invoice_url: 'https://nowpayments.io/payment/?iid=7777',
      })
      saveInvoice.mockResolvedValue({})

      const { req, res } = buildReq({ paymentMethod: 'crypto', priceId: 'price_mo' })
      await handler(req, res)

      expect(res._getStatusCode()).toBe(200)
      expect(checkoutResponseSchema.parse(res._getJSONData()).url).toBe(
        'https://nowpayments.io/payment/?iid=7777',
      )
      expect(saveInvoice.mock.calls[0][0].data).toMatchObject({
        nowPaymentsId: '7777',
        stripeInvoiceId: 'in_2',
        userId: 'user_1',
      })
    })

    it('returns the Stripe checkout URL for a card checkout', async () => {
      createSession.mockResolvedValue({
        url: 'https://checkout.stripe.com/abc',
      })

      const { req, res } = buildReq({ priceId: 'price_mo' })
      await handler(req, res)

      expect(res._getStatusCode()).toBe(200)
      expect(checkoutResponseSchema.parse(res._getJSONData()).url).toBe(
        'https://checkout.stripe.com/abc',
      )
      expect(createInvoice).not.toHaveBeenCalled()
      expect(saveInvoice).not.toHaveBeenCalled()
      const checkoutParams = createSession.mock.calls[0]?.[0]
      expect(checkoutParams?.subscription_data?.trial_period_days).toBe(14)
    })

    it('does not grant a trial when Stripe has a prior subscription missing from the database', async () => {
      listSubscriptions.mockResolvedValue({ data: [{ id: 'sub_previous' }] })
      createSession.mockResolvedValue({
        url: 'https://checkout.stripe.com/returning',
      })

      const { req, res } = buildReq({ priceId: 'price_mo' })
      await handler(req, res)

      expect(res._getStatusCode()).toBe(200)
      expect(listSubscriptions).toHaveBeenCalledOnce()
      const checkoutParams = createSession.mock.calls[0]?.[0]
      expect(checkoutParams?.subscription_data).not.toHaveProperty('trial_period_days')
    })

    it('does not grant a trial to an account with local subscription history', async () => {
      findCustomer.mockResolvedValue({ stripeCustomerId: 'cus_1' })
      createSession.mockResolvedValue({
        url: 'https://checkout.stripe.com/returning',
      })

      const { req, res } = buildReq({ priceId: 'price_mo' })
      await handler(req, res)

      expect(res._getStatusCode()).toBe(200)
      expect(listSubscriptions).not.toHaveBeenCalled()
      const checkoutParams = createSession.mock.calls[0]?.[0]
      expect(checkoutParams?.subscription_data).not.toHaveProperty('trial_period_days')
    })

    it('fails closed on trial eligibility lookup errors without blocking checkout', async () => {
      listSubscriptions.mockImplementation(() => {
        throw new Error('Stripe unavailable')
      })
      createSession.mockResolvedValue({
        url: 'https://checkout.stripe.com/no-trial',
      })

      const { req, res } = buildReq({ priceId: 'price_mo' })
      await handler(req, res)

      expect(res._getStatusCode()).toBe(200)
      const checkoutParams = createSession.mock.calls[0]?.[0]
      expect(checkoutParams?.subscription_data).not.toHaveProperty('trial_period_days')
    })
  })

  it.each(['crypto', 'paypal', 'unknown'])(
    'never substitutes a card for unavailable %s checkout',
    async (paymentMethod) => {
      featureFlags.enableCryptoPayments = false
      const { req, res } = buildReq({ paymentMethod, priceId: 'price_mo' })
      await handler(req, res)
      expect(res._getStatusCode()).toBe(400)
      expect(retrievePrice).not.toHaveBeenCalled()
      expect(createSession).not.toHaveBeenCalled()
      expect(createInvoice).not.toHaveBeenCalled()
    },
  )

  describe('live subscription guard', () => {
    // A renewal that was declined, followed by a fresh checkout, left two card plans billing the
    // Same customer. A user with a live card plan is sent to the billing portal instead.

    it.each(['ACTIVE', 'TRIALING', 'PAST_DUE'] as const)(
      'refuses a second card subscription while a %s plan is live',
      async (status) => {
        findPlans.mockResolvedValue([{ status, stripeSubscriptionId: 'sub_live' }])

        const { req, res } = buildReq({ priceId: 'price_mo' })
        await handler(req, res)

        expect(res._getStatusCode()).toBe(409)
        expect(res._getJSONData()).toMatchObject({ code: 'LIVE_SUBSCRIPTION_EXISTS' })
        expect(createSession).not.toHaveBeenCalled()
        expect(newInvoice).not.toHaveBeenCalled()
        expect(transaction).not.toHaveBeenCalled()
      },
    )

    it('lets a user with only canceled card plans subscribe again', async () => {
      findPlans.mockResolvedValue([{ status: 'CANCELED', stripeSubscriptionId: 'sub_old' }])
      createSession.mockResolvedValue({
        url: 'https://checkout.stripe.com/resubscribe',
      })

      const { req, res } = buildReq({ priceId: 'price_mo' })
      await handler(req, res)

      expect(res._getStatusCode()).toBe(200)
      expect(createSession).toHaveBeenCalledOnce()
    })

    it('lets a crypto plan switch to a card subscription', async () => {
      findPlans.mockResolvedValue([{ status: 'ACTIVE', stripeSubscriptionId: 'crypto_cs_1' }])
      createSession.mockResolvedValue({
        url: 'https://checkout.stripe.com/from-crypto',
      })

      const { req, res } = buildReq({ priceId: 'price_mo' })
      await handler(req, res)

      expect(res._getStatusCode()).toBe(200)
      expect(createSession).toHaveBeenCalledOnce()
    })

    it('lets a live card plan upgrade to lifetime', async () => {
      findPlans.mockResolvedValue([{ status: 'PAST_DUE', stripeSubscriptionId: 'sub_live' }])
      retrievePrice.mockResolvedValue({
        active: true,
        currency: 'usd',
        id: 'price_life',
        product: 'prod_1',
        type: 'one_time',
        unit_amount: 9900,
      })
      createSession.mockResolvedValue({
        url: 'https://checkout.stripe.com/lifetime',
      })

      const { req, res } = buildReq({ priceId: 'price_life' })
      await handler(req, res)

      expect(res._getStatusCode()).toBe(200)
      expect(createSession).toHaveBeenCalledOnce()
      expect(findPlans).not.toHaveBeenCalled()
    })

    it('lets a live card plan switch to a crypto invoice', async () => {
      findPlans.mockResolvedValue([{ status: 'ACTIVE', stripeSubscriptionId: 'sub_live' }])
      newInvoice.mockResolvedValue({ id: 'in_3' })
      addInvoiceItem.mockResolvedValue({})
      finalizeInvoice.mockResolvedValue({
        amount_remaining: 1300,
        currency: 'usd',
        customer: 'cus_1',
        id: 'in_3',
      })
      updateInvoice.mockResolvedValue({})
      createInvoice.mockResolvedValue({
        id: 4242,
        invoice_url: 'https://nowpayments.io/payment/?iid=4242',
      })
      saveInvoice.mockResolvedValue({})

      const { req, res } = buildReq({ paymentMethod: 'crypto', priceId: 'price_mo' })
      await handler(req, res)

      expect(res._getStatusCode()).toBe(200)
      expect(createInvoice).toHaveBeenCalledOnce()
    })

    it.each(['card', 'crypto'])(
      'asks a member with paid PayPal time left to wait before a new %s plan',
      async (paymentMethod) => {
        findPlans.mockResolvedValue([
          {
            cancelAtPeriodEnd: true,
            currentPeriodEnd: new Date('2099-01-01T00:00:00.000Z'),
            status: 'ACTIVE',
            stripeSubscriptionId: 'paypal_I-1',
          },
        ])
        const { req, res } = buildReq({ paymentMethod, priceId: 'price_mo' })
        await handler(req, res)

        expect(res._getStatusCode()).toBe(409)
        expect(createSession).not.toHaveBeenCalled()
        expect(newInvoice).not.toHaveBeenCalled()
      },
    )
  })

  describe('auth guards', () => {
    it('rejects unauthenticated requests', async () => {
      getServerSession.mockResolvedValue(null)
      const { req, res } = buildReq()
      await handler(req, res)
      expect(res._getStatusCode()).toBe(401)
      expect(transaction).not.toHaveBeenCalled()
    })

    it('rejects impersonated sessions', async () => {
      getServerSession.mockResolvedValue(apiSession({ ...session.user, isImpersonating: true }))
      const { req, res } = buildReq()
      await handler(req, res)
      expect(res._getStatusCode()).toBe(403)
      expect(transaction).not.toHaveBeenCalled()
    })

    it('rejects requests missing priceId', async () => {
      const { req, res } = buildReq({})
      await handler(req, res)
      expect(res._getStatusCode()).toBe(400)
      expect(transaction).not.toHaveBeenCalled()
    })

    it('rejects price IDs outside the configured checkout allowlist', async () => {
      const { req, res } = buildReq({ priceId: 'price_unknown' })

      await handler(req, res)

      expect(res._getStatusCode()).toBe(400)
      expect(retrievePrice).not.toHaveBeenCalled()
      expect(transaction).not.toHaveBeenCalled()
    })

    it('rejects configured prices whose Stripe attributes do not match', async () => {
      retrievePrice.mockResolvedValue({
        active: false,
        currency: 'usd',
        recurring: { interval: 'month', interval_count: 1 },
        type: 'recurring',
      })
      const { req, res } = buildReq({ priceId: 'price_mo' })

      await handler(req, res)

      expect(res._getStatusCode()).toBe(400)
      expect(transaction).not.toHaveBeenCalled()
    })
  })
})
