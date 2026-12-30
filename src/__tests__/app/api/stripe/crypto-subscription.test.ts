import type { Prisma, Subscription } from '@prisma/client'
import type Stripe from 'stripe'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'
import { stripe } from '@/lib/stripe-server'

import { configureCheckout, retrieveInvoice } from './checkout-fixture'

const { CRYPTO_PRICE_IDS, getCurrentPeriod, getPriceId } = await import('@/utils/subscription')
const { createCryptoSubscription, findExistingCryptoSubscription } =
  await import('@/lib/stripe/utils/subscription-utils')
const { handleCheckoutCompleted } = await import('@/lib/stripe/handlers/checkout-events')
const { stripeEvent } = await import('./webhook-fixtures')
const userId = 'user-123'
const customerId = 'cus_123'
const session = { id: 'cs_test', payment_intent: 'pi_test' }
const existing = {
  currentPeriodEnd: new Date('2026-04-12T12:00:00Z'),
  id: 'old-sub',
  metadata: { isCryptoPayment: 'true', renewalInvoiceId: 'in_pending' },
  stripePriceId: 'price_mo',
}

type StoredPlan = Pick<Subscription, 'id'> &
  Partial<Pick<Subscription, 'currentPeriodEnd' | 'metadata' | 'stripePriceId'>>
const plans: {
  create: (args: Prisma.SubscriptionCreateArgs) => Promise<Pick<Subscription, 'id'>>
  findFirst: (args: Prisma.SubscriptionFindFirstArgs) => Promise<StoredPlan | null>
  update: (args: Prisma.SubscriptionUpdateArgs) => Promise<Pick<Subscription, 'id'>>
} = prisma.subscription
const {
  invoices,
  invoiceItems,
  prices,
}: {
  invoices: {
    create: (params: Stripe.InvoiceCreateParams) => Promise<Pick<Stripe.Invoice, 'id'>>
    del: (id: string) => Promise<Pick<Stripe.DeletedInvoice, 'id'>>
  }
  invoiceItems: {
    create: (params: Stripe.InvoiceItemCreateParams) => Promise<Pick<Stripe.InvoiceItem, 'id'>>
  }
  prices: { retrieve: (id: string) => Promise<Pick<Stripe.Price, 'unit_amount'>> }
} = stripe
const sessions: {
  listLineItems: (id: string) => Promise<{ data: { price: Pick<Stripe.Price, 'id'> | null }[] }>
} = stripe.checkout.sessions

const findPlan = vi.spyOn(plans, 'findFirst')
const savePlan = vi.spyOn(plans, 'create')
const updatePlan = vi.spyOn(plans, 'update')
const createRenewal = vi.spyOn(invoices, 'create')
const removeInvoice = vi.spyOn(invoices, 'del')
const retrievePrice = vi.spyOn(prices, 'retrieve')
const addItem = vi.spyOn(invoiceItems, 'create')
const listLineItems = vi.spyOn(sessions, 'listLineItems')

const createPlan = async (priceId: string) =>
  await createCryptoSubscription(
    userId,
    session,
    priceId,
    customerId,
    prisma,
    existing.currentPeriodEnd,
  )

const checkout = async (priceId: string) => {
  listLineItems.mockResolvedValue({ data: [{ price: { id: priceId } }] })
  const event = stripeEvent('checkout.session.completed', {
    ...session,
    customer: customerId,
    metadata: { isCryptoPayment: 'true', userId },
    mode: 'payment',
    payment_status: 'paid',
  })
  if (event.type !== 'checkout.session.completed') {
    throw new Error('Invalid checkout fixture')
  }
  return await handleCheckoutCompleted(event.data.object, prisma)
}

describe('crypto subscriptions', () => {
  beforeEach(() => {
    configureCheckout()
    findPlan.mockResolvedValue(null)
    vi.spyOn(prisma.subscription, 'findMany').mockResolvedValue([])
    savePlan.mockResolvedValue({ id: 'new-sub' })
    updatePlan.mockResolvedValue({ id: existing.id })
    createRenewal.mockResolvedValue({ id: 'in_renew' })
    retrieveInvoice.mockResolvedValue({ id: 'in_pending', status: 'draft' })
    removeInvoice.mockResolvedValue({ id: 'in_pending' })
    retrievePrice.mockResolvedValue({ unit_amount: 600 })
    addItem.mockResolvedValue({ id: 'ii_123' })
  })

  it('looks up recurring crypto plans and one-time payments by session for the same user', async () => {
    findPlan.mockResolvedValue(existing)
    const result = await findExistingCryptoSubscription(userId, customerId, session.id, prisma)
    expect(result).toStrictEqual(existing)
    expect(findPlan).toHaveBeenCalledExactlyOnceWith({
      where: {
        OR: [
          {
            metadata: { equals: 'true', path: ['isCryptoPayment'] },
            stripeCustomerId: customerId,
            transactionType: 'RECURRING',
          },
          { stripeSubscriptionId: 'crypto_cs_test' },
        ],
        userId,
      },
    })
  })

  it('returns null when there is no crypto subscription', async () => {
    await expect(
      findExistingCryptoSubscription(userId, customerId, session.id, prisma),
    ).resolves.toBeNull()
  })

  it.each([
    ['monthly', 'price_mo'],
    ['annual', 'price_yr'],
    ['lifetime', 'price_life'],
  ] as const)('resolves the configured %s price', (period, id) => {
    expect(CRYPTO_PRICE_IDS).toContainEqual({
      annual: 'price_yr',
      lifetime: 'price_life',
      monthly: 'price_mo',
      tier: 'PRO',
    })
    expect(getPriceId('PRO', period, true)).toBe(id)
    expect(getCurrentPeriod(id)).toBe(period)
  })

  it.each([
    ['monthly', 'price_mo', 600, '2026-05-12T12:00:00.000Z', '2026-05-05T12:00:00.000Z'],
    ['annual', 'price_yr', 5700, '2027-04-12T12:00:00.000Z', '2027-04-05T12:00:00.000Z'],
  ] as const)(
    'creates a %s plan with renewal seven days before expiry',
    async (period, priceId, amount, expiry, renewal) => {
      retrievePrice.mockResolvedValue({ unit_amount: amount })
      await expect(createPlan(priceId)).resolves.toBeTruthy()
      expect(createRenewal.mock.calls[0][0]).toMatchObject({
        automatically_finalizes_at: Date.parse(renewal) / 1000,
        collection_method: 'send_invoice',
        customer: customerId,
        metadata: {
          isCryptoPayment: 'true',
          isRenewalInvoice: 'true',
          originalCheckoutSession: session.id,
          pricePeriod: period,
          userId,
        },
      })
      expect(addItem.mock.calls[0][0]).toMatchObject({
        amount,
        customer: customerId,
        invoice: 'in_renew',
      })
      expect(savePlan.mock.calls[0][0].data).toMatchObject({
        cancelAtPeriodEnd: true,
        currentPeriodEnd: new Date(expiry),
        metadata: {
          checkoutSessionId: session.id,
          isCryptoPayment: 'true',
          paymentIntentId: 'pi_test',
          priceType: period,
          renewalDueDate: renewal,
          renewalInvoiceId: 'in_renew',
        },
        status: 'ACTIVE',
        stripeCustomerId: customerId,
        stripePriceId: priceId,
        stripeSubscriptionId: 'crypto_cs_test',
        tier: 'PRO',
        transactionType: 'RECURRING',
        userId,
      })
    },
  )

  it('creates a lifetime plan without a renewal', async () => {
    await expect(createPlan('price_life')).resolves.toBeTruthy()
    expect(savePlan.mock.calls[0][0].data).toMatchObject({
      cancelAtPeriodEnd: false,
      status: 'ACTIVE',
      stripeCustomerId: customerId,
      stripePriceId: 'price_life',
      tier: 'PRO',
      transactionType: 'LIFETIME',
      userId,
    })
    expect(createRenewal).not.toHaveBeenCalled()
  })

  it('does not duplicate an active lifetime plan', async () => {
    findPlan.mockResolvedValue({ id: 'existing-lifetime' })
    await expect(createPlan('price_life')).resolves.toBeTruthy()
    expect(findPlan.mock.calls[0][0].where).toStrictEqual({
      status: 'ACTIVE',
      transactionType: 'LIFETIME',
      userId,
    })
    expect(savePlan).not.toHaveBeenCalled()
  })

  it('preserves paid time and records a failed renewal when creating the invoice fails', async () => {
    createRenewal.mockRejectedValueOnce(new Error('Stripe unavailable'))
    await expect(createPlan('price_mo')).resolves.toBeTruthy()
    expect(savePlan.mock.calls[0][0].data).toMatchObject({
      currentPeriodEnd: new Date('2026-05-12T12:00:00.000Z'),
      metadata: { isCryptoPayment: 'true', renewalError: 'true' },
      status: 'ACTIVE',
    })
    expect(addItem).not.toHaveBeenCalled()
  })

  it('propagates database errors when no subscription can be saved', async () => {
    savePlan.mockRejectedValue(new Error('Database unavailable'))
    await expect(createPlan('price_mo')).rejects.toThrow('Database unavailable')
  })

  it.each([
    ['price_mo', 'price_yr', 'annual', '2027-04-12T12:00:00.000Z'],
    ['price_yr', 'price_mo', 'monthly', '2026-05-12T12:00:00.000Z'],
  ])(
    'replaces %s with %s while preserving paid time',
    async (previousPriceId, priceId, period, expiry) => {
      findPlan.mockResolvedValue({ ...existing, stripePriceId: previousPriceId })
      await expect(checkout(priceId)).resolves.toBeTruthy()
      expect(removeInvoice).toHaveBeenCalledExactlyOnceWith('in_pending')
      expect(updatePlan.mock.calls[0][0]).toMatchObject({
        data: {
          metadata: { previousPriceId, previousRenewalInvoiceId: 'in_pending', upgradedTo: period },
          status: 'CANCELED',
        },
        where: { id: existing.id },
      })
      expect(savePlan.mock.calls[0][0].data).toMatchObject({
        currentPeriodEnd: new Date(expiry),
        stripePriceId: priceId,
      })
    },
  )

  it.each(['price_life', 'price_mo'])(
    'does not replace %s with a monthly plan',
    async (stripePriceId) => {
      findPlan.mockResolvedValue({
        ...existing,
        metadata: { isCryptoPayment: 'true' },
        stripePriceId,
      })
      await expect(checkout('price_mo')).resolves.toBeTruthy()
      expect(savePlan).not.toHaveBeenCalled()
      expect(updatePlan).not.toHaveBeenCalled()
      expect(createRenewal).not.toHaveBeenCalled()
    },
  )
})
