import type { Subscription } from '@prisma/client'
import { Stripe } from 'stripe'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createNodePrismaClient } from '@/lib/db'
import { stripe } from '@/lib/stripe-server'
import { handleInvoiceEvent } from '@/lib/stripe/handlers/invoice-events'

// Price IDs are read once, when the module loads.
vi.hoisted(() => {
  vi.stubEnv('NEXT_PUBLIC_STRIPE_PRO_ANNUAL_PRICE_ID', 'price_annual')
  vi.stubEnv('NEXT_PUBLIC_STRIPE_PRO_MONTHLY_PRICE_ID', 'price_monthly')
})

const testStripe = new Stripe('sk_test_dummy')
const webhookSecret = 'whsec_test'

interface InvoiceMetadata {
  isCryptoPayment: string
  paymentProvider?: string
  stripePriceId?: string
  userId: string
}

interface InvoiceFixture {
  dueDate?: number
  metadata: InvoiceMetadata
  status: string
}

const buildInvoice = function buildInvoice(fixture: InvoiceFixture): Stripe.Invoice {
  const payload = JSON.stringify({
    data: {
      object: {
        customer: 'cus_crypto',
        due_date: fixture.dueDate,
        id: 'in_crypto',
        lines: { data: [] },
        metadata: fixture.metadata,
        object: 'invoice',
        status: fixture.status,
      },
    },
    id: 'evt_crypto',
    object: 'event',
    type: 'invoice.paid',
  })
  const event = testStripe.webhooks.constructEvent(
    payload,
    testStripe.webhooks.generateTestHeaderString({ payload, secret: webhookSecret }),
    webhookSecret,
  )
  if (event.type !== 'invoice.paid') {
    throw new Error('fixture must be an invoice.paid event')
  }
  return event.data.object
}

// Stripe's own event parser types these fixtures, as with the invoice above.
const signedEvent = function signedEvent(type: string, objectJson: string): Stripe.Event {
  const payload = `{"data":{"object":${objectJson}},"id":"evt_${type}","object":"event","type":"${type}"}`
  return testStripe.webhooks.constructEvent(
    payload,
    testStripe.webhooks.generateTestHeaderString({ payload, secret: webhookSecret }),
    webhookSecret,
  )
}

const lastResponse = { headers: {}, requestId: 'req_test', statusCode: 200 }

const monthlyPrice = function monthlyPrice(): Stripe.Response<Stripe.Price> {
  const event = signedEvent(
    'price.created',
    '{"id":"price_monthly","object":"price","unit_amount":600}',
  )
  if (event.type !== 'price.created') {
    throw new Error('fixture must be a price.created event')
  }
  return { ...event.data.object, lastResponse }
}

const nextInvoiceItem = function nextInvoiceItem(): Stripe.Response<Stripe.InvoiceItem> {
  const event = signedEvent('invoiceitem.created', '{"id":"ii_next","object":"invoiceitem"}')
  if (event.type !== 'invoiceitem.created') {
    throw new Error('fixture must be an invoiceitem.created event')
  }
  return { ...event.data.object, lastResponse }
}

const firstPurchase = buildInvoice({
  metadata: { isCryptoPayment: 'true', paymentProvider: 'nowpayments', userId: 'user_crypto' },
  status: 'paid',
})
const renewal = buildInvoice({
  metadata: { isCryptoPayment: 'true', userId: 'user_crypto' },
  status: 'paid',
})
const overdueCheckout = buildInvoice({
  dueDate: 1_700_000_000,
  metadata: { isCryptoPayment: 'true', paymentProvider: 'nowpayments', userId: 'user_crypto' },
  status: 'open',
})

const creditedSubscription: Subscription = {
  cancelAtPeriodEnd: true,
  createdAt: new Date('2026-10-11T17:00:00.000Z'),
  currentPeriodEnd: new Date('2026-11-11T17:00:00.000Z'),
  id: 'sub_credited',
  isGift: false,
  metadata: {},
  status: 'ACTIVE',
  stripeCustomerId: 'cus_crypto',
  stripePriceId: 'price_monthly',
  stripeSubscriptionId: 'crypto_opennode_in_crypto',
  tier: 'PRO',
  transactionType: 'RECURRING',
  updatedAt: new Date('2026-10-11T17:00:00.000Z'),
  userId: 'user_crypto',
}

const createTransaction = (existingCredit: Subscription | null) => {
  const tx = createNodePrismaClient()
  vi.spyOn(tx, '$executeRaw').mockResolvedValue(0)
  const findFirst = vi.spyOn(tx.subscription, 'findFirst').mockResolvedValue(existingCredit)
  const create = vi.spyOn(tx.subscription, 'create').mockResolvedValue(creditedSubscription)
  const update = vi.spyOn(tx.subscription, 'update').mockResolvedValue(creditedSubscription)
  return { create, findFirst, tx, update }
}

const providerInvoice = buildInvoice({
  metadata: {
    isCryptoPayment: 'true',
    paymentProvider: 'nowpayments',
    stripePriceId: 'price_monthly',
    userId: 'user_crypto',
  },
  status: 'paid',
})

const buyThroughProvider = (existing: Partial<Subscription>) => {
  vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_dummy')
  vi.spyOn(stripe.invoices, 'create').mockResolvedValue({
    ...renewal,
    id: 'in_next',
    lastResponse,
  })
  vi.spyOn(stripe.prices, 'retrieve').mockResolvedValue(monthlyPrice())
  vi.spyOn(stripe.invoiceItems, 'create').mockResolvedValue(nextInvoiceItem())
  const { create, findFirst, tx, update } = createTransaction(null)
  findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({
    ...creditedSubscription,
    metadata: { isCryptoPayment: 'true' },
    stripeSubscriptionId: 'crypto_opennode_in_original',
    ...existing,
  })
  // A plan change creates a row. Buying the same plan again updates the existing one.
  const saved = () => (create.mock.calls[0] ?? update.mock.calls[0])?.[0].data
  return { saved, tx }
}

describe(handleInvoiceEvent, () => {
  describe('a crypto invoice that was already credited', () => {
    it('is not credited a second time when Stripe repeats the payment', async () => {
      const { create, findFirst, tx, update } = createTransaction(creditedSubscription)

      const handled = await handleInvoiceEvent(firstPurchase, tx)

      expect(handled).toBeTruthy()
      expect(create).not.toHaveBeenCalled()
      expect(update).not.toHaveBeenCalled()
      expect(findFirst).toHaveBeenCalledOnce()
    })

    it('does not extend a renewal a second time either', async () => {
      const { update, tx } = createTransaction(creditedSubscription)

      const handled = await handleInvoiceEvent(renewal, tx)

      expect(handled).toBeTruthy()
      expect(update).not.toHaveBeenCalled()
    })
  })

  describe('failures that used to be reported as success', () => {
    it('fails a paid crypto invoice that has no price to credit', async () => {
      const { create, tx } = createTransaction(null)

      const handled = await handleInvoiceEvent(firstPurchase, tx)

      expect(handled).toBeFalsy()
      expect(create).not.toHaveBeenCalled()
    })

    it('fails a paid renewal invoice that matches no subscription and was never credited', async () => {
      const { tx, update } = createTransaction(null)

      const handled = await handleInvoiceEvent(renewal, tx)

      expect(handled).toBeFalsy()
      expect(update).not.toHaveBeenCalled()
    })
  })

  describe('deliberate skips that must stay successful', () => {
    it('accepts an abandoned checkout that went overdue and has no subscription to move', async () => {
      const { tx, update } = createTransaction(null)

      const handled = await handleInvoiceEvent(overdueCheckout, tx)

      expect(handled).toBeTruthy()
      expect(update).not.toHaveBeenCalled()
    })
  })

  describe('an unpaid invoice that belongs to no plan', () => {
    it.each([
      { dueDate: 1_700_000_000, status: 'open' },
      { status: 'uncollectible' },
      { status: 'void' },
    ])('leaves the active plan alone when the invoice is $status', async ({ dueDate, status }) => {
      const { findFirst, tx, update } = createTransaction(creditedSubscription)
      // The first lookup asks which plan the invoice renews.
      findFirst.mockResolvedValueOnce(null)
      const invoice = buildInvoice({
        dueDate,
        metadata: {
          isCryptoPayment: 'true',
          paymentProvider: 'nowpayments',
          userId: 'user_crypto',
        },
        status,
      })

      await expect(handleInvoiceEvent(invoice, tx)).resolves.toBeTruthy()
      expect(update).not.toHaveBeenCalled()
    })
  })

  describe('unpaid crypto renewals', () => {
    const pending = {
      ...creditedSubscription,
      metadata: { priceType: 'monthly', renewalInvoiceId: 'in_crypto' },
    }

    it('marks the subscription past due while the overdue invoice remains open', async () => {
      const { tx, update } = createTransaction(pending)

      await expect(handleInvoiceEvent(overdueCheckout, tx)).resolves.toBeTruthy()
      expect(update.mock.calls[0]?.[0].data).toMatchObject({
        metadata: { ...pending.metadata, lastOverdueInvoiceId: 'in_crypto' },
        status: 'PAST_DUE',
      })
    })

    it.each(['void', 'uncollectible'])('cancels a subscription on a %s invoice', async (status) => {
      const { tx, update } = createTransaction(pending)
      const invoice = buildInvoice({
        metadata: { isCryptoPayment: 'true', userId: 'user_crypto' },
        status,
      })

      await expect(handleInvoiceEvent(invoice, tx)).resolves.toBeTruthy()
      expect(update.mock.calls[0]?.[0].data).toMatchObject({
        metadata: {
          ...pending.metadata,
          cancellationReason: 'invoice_uncollectible',
          lastUnpaidInvoiceId: 'in_crypto',
        },
        status: 'CANCELED',
      })
    })
  })

  describe('paid crypto renewals', () => {
    afterEach(() => {
      vi.restoreAllMocks()
      vi.unstubAllEnvs()
      vi.useRealTimers()
    })

    it('extends an existing provider subscription from its paid end and records the credit', async () => {
      vi.useFakeTimers({ now: new Date('2026-11-01T12:00:00.000Z'), toFake: ['Date'] })
      const invoice = buildInvoice({
        metadata: {
          isCryptoPayment: 'true',
          paymentProvider: 'nowpayments',
          stripePriceId: 'price_monthly',
          userId: 'user_crypto',
        },
        status: 'paid',
      })
      const { create, findFirst, tx, update } = createTransaction(null)
      findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({
        ...creditedSubscription,
        metadata: { isCryptoPayment: 'true' },
        stripeSubscriptionId: 'crypto_opennode_in_original',
      })

      await expect(handleInvoiceEvent(invoice, tx)).resolves.toBeTruthy()
      expect(create).not.toHaveBeenCalled()
      expect(update).toHaveBeenCalledOnce()
      expect(update.mock.calls[0]?.[0].data).toMatchObject({
        currentPeriodEnd: new Date('2026-12-11T17:00:00.000Z'),
        metadata: { isCryptoPayment: 'true', lastRenewalInvoiceId: 'in_crypto' },
        status: 'ACTIVE',
      })
    })

    it.each([
      { change: 'the same plan', price: 'price_monthly', status: 'PAST_DUE' },
      { change: 'a different plan', price: 'price_annual', status: 'PAST_DUE' },
      { change: 'the same plan two days late', price: 'price_monthly', status: 'ACTIVE' },
    ] as const)(
      'starts a new period today when a lapsed customer buys $change',
      async ({ price, status }) => {
        vi.useFakeTimers({ now: new Date('2026-11-18T12:00:00.000Z'), toFake: ['Date'] })
        const { saved, tx } = buyThroughProvider({
          currentPeriodEnd: new Date('2026-11-16T00:00:00.000Z'),
          status,
          stripePriceId: price,
        })

        await expect(handleInvoiceEvent(providerInvoice, tx)).resolves.toBeTruthy()
        expect(saved()).toMatchObject({
          currentPeriodEnd: new Date('2026-12-18T12:00:00.000Z'),
          status: 'ACTIVE',
        })
      },
    )

    it('keeps the remaining paid time when the plan changes early', async () => {
      vi.useFakeTimers({ now: new Date('2026-11-01T12:00:00.000Z'), toFake: ['Date'] })
      const { saved, tx } = buyThroughProvider({ stripePriceId: 'price_annual' })

      await expect(handleInvoiceEvent(providerInvoice, tx)).resolves.toBeTruthy()
      expect(saved()).toMatchObject({
        currentPeriodEnd: new Date('2026-12-11T17:00:00.000Z'),
        status: 'ACTIVE',
      })
    })

    it('credits a paid renewal even if Stripe cannot create the next draft', async () => {
      vi.useFakeTimers({ now: new Date('2026-11-08T12:00:00.000Z'), toFake: ['Date'] })
      vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_dummy')
      vi.spyOn(stripe.invoices, 'create').mockRejectedValue(new Error('draft creation failed'))
      const { findFirst, tx, update } = createTransaction(null)
      findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({
        ...creditedSubscription,
        metadata: { priceType: 'annual', renewalInvoiceId: 'in_crypto' },
        stripeSubscriptionId: 'crypto_opennode_in_original',
      })

      await expect(handleInvoiceEvent(renewal, tx)).resolves.toBeTruthy()
      expect(update).toHaveBeenCalledOnce()
      expect(update.mock.calls[0]?.[0].data).toMatchObject({
        currentPeriodEnd: new Date('2027-11-11T17:00:00.000Z'),
        metadata: {
          previousRenewalInvoiceId: 'in_crypto',
          priceType: 'annual',
          renewalError: 'true',
        },
        status: 'ACTIVE',
      })
    })

    it('starts a lapsed period at the time of payment', async () => {
      vi.useFakeTimers({ now: new Date('2026-11-18T12:00:00.000Z'), toFake: ['Date'] })
      vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_dummy')
      vi.spyOn(stripe.invoices, 'create').mockResolvedValue({
        ...renewal,
        id: 'in_next',
        lastResponse,
      })
      vi.spyOn(stripe.prices, 'retrieve').mockResolvedValue(monthlyPrice())
      vi.spyOn(stripe.invoiceItems, 'create').mockResolvedValue(nextInvoiceItem())
      const lapsed: Subscription = {
        ...creditedSubscription,
        currentPeriodEnd: new Date('2026-01-01T00:00:00.000Z'),
        metadata: { priceType: 'monthly', renewalInvoiceId: 'in_crypto' },
        status: 'CANCELED',
      }
      const { findFirst, tx, update } = createTransaction(null)
      findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(lapsed)

      const handled = await handleInvoiceEvent(renewal, tx)

      expect(handled).toBeTruthy()
      expect(update.mock.calls[0]?.[0].data).toMatchObject({
        currentPeriodEnd: new Date('2026-12-18T12:00:00.000Z'),
        status: 'ACTIVE',
      })
    })
  })
})
