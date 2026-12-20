import type { NowPaymentsInvoice, OpenNodeCharge, Prisma } from '@prisma/client'
import type Stripe from 'stripe'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'
import { stripe } from '@/lib/stripe-server'

import { createApiMocks } from './api-fixtures'
import { apiSession, getServerSession } from './session-fixture'

vi.stubEnv('OPENNODE_API_KEY', 'test-api-key')
vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_dummy')
const openNode = await import('@/lib/opennode')
const payments = await import('@/lib/opennode-payment')
const { default: handler } = await import('@/pages/api/payment-status')
const chargeStatus = vi.spyOn(openNode, 'getOpenNodeChargeStatus')
const processPayment = vi.spyOn(payments, 'processConfirmedOpenNodePayment')
const invoices: { retrieve: (id: string) => Promise<Partial<Stripe.Invoice>> } = stripe.invoices
const retrieveInvoice = vi.spyOn(invoices, 'retrieve')
const findCharge = vi.spyOn(prisma.openNodeCharge, 'findUnique')
const updateCharge = vi.spyOn(prisma.openNodeCharge, 'update')
const nowPayments: {
  findUnique: (
    args: Prisma.NowPaymentsInvoiceFindUniqueArgs,
  ) => Promise<Pick<
    NowPaymentsInvoice,
    'createdAt' | 'nowPaymentsId' | 'priceAmount' | 'priceCurrency' | 'status' | 'stripeInvoiceId'
  > | null>
} = prisma.nowPaymentsInvoice
const findInvoice = vi.spyOn(nowPayments, 'findUnique')
const subscriptions: { findFirst: () => Promise<{ id: string } | null> } = prisma.subscription
const findSubscription = vi.spyOn(subscriptions, 'findFirst')

const openNodeCharge: OpenNodeCharge = {
  amount: 131_136,
  createdAt: new Date('2026-04-29T20:00:00.000Z'),
  currency: 'USD',
  hostedCheckoutUrl: null,
  id: 'row_1',
  lastWebhookAt: null,
  metadata: {},
  openNodeChargeId: 'charge_1',
  status: 'processing',
  stripeCustomerId: 'cus_1',
  stripeInvoiceId: 'in_1',
  updatedAt: new Date('2026-04-29T20:00:00.000Z'),
  userId: 'user_1',
}

const invoice: Partial<Stripe.Invoice> = {
  amount_due: 9900,
  currency: 'usd',
  customer: 'cus_1',
  customer_email: 'user@example.com',
  id: 'in_1',
  metadata: { userId: 'user_1' },
  number: 'F3F91300-0012',
  status: 'open',
  total: 9900,
}

describe('payment-status API', () => {
  beforeEach(() => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_dummy')
    getServerSession.mockResolvedValue(apiSession({ id: 'user_1' }))
    retrieveInvoice
      .mockResolvedValueOnce(invoice)
      .mockResolvedValueOnce({ ...invoice, status: 'paid' })
    findCharge.mockResolvedValue(openNodeCharge)
    updateCharge.mockResolvedValue({
      ...openNodeCharge,
      status: 'paid',
    })
    chargeStatus.mockResolvedValue({
      amount: 131_136,
      currency: 'USD',
      hosted_checkout_url: 'https://example.com/charge',
      id: 'charge_1',
      status: 'paid',
    })
    processPayment.mockResolvedValue({
      processed: true,
      reason: 'processed',
      stripeInvoiceMarkedPaid: true,
      subscriptionCreated: true,
    })
  })

  it('activates the subscription when polling discovers a confirmed OpenNode payment', async () => {
    const { req, res } = createApiMocks({
      method: 'GET',
      query: { invoiceId: 'in_1' },
    })

    await handler(req, res)

    expect(res.statusCode).toBe(200)
    const updatedAt: unknown = expect.any(Date)
    expect(updateCharge).toHaveBeenCalledWith({
      data: {
        status: 'paid',
        updatedAt,
      },
      where: { id: 'row_1' },
    })
    expect(processPayment).toHaveBeenCalledWith(
      {
        ...openNodeCharge,
        status: 'paid',
      },
      'paid',
    )
    expect(res._getJSONData()).toMatchObject({
      amount: 99,
      chargeId: 'charge_1',
      currency: 'usd',
      invoice: {
        id: 'in_1',
        status: 'paid',
      },
      invoiceId: 'in_1',
      status: 'paid',
    })
  })

  it('reports a NOWPayments invoice instead of answering 404 when there is no OpenNode charge', async () => {
    findCharge.mockResolvedValue(null)
    findInvoice.mockResolvedValue({
      createdAt: new Date('2026-10-14T20:00:00.000Z'),
      nowPaymentsId: 'np_inv_1',
      priceAmount: 99,
      priceCurrency: 'usd',
      status: 'finished',
      stripeInvoiceId: 'in_1',
    })
    findSubscription.mockResolvedValue({ id: 'sub_1' })
    const { req, res } = createApiMocks({
      method: 'GET',
      query: { invoiceId: 'in_1' },
    })

    await handler(req, res)

    expect(res.statusCode).toBe(200)
    expect(chargeStatus).not.toHaveBeenCalled()
    expect(res._getJSONData()).toMatchObject({
      chargeId: 'np_inv_1',
      invoiceId: 'in_1',
      status: 'finished',
      statusInfo: { type: 'success' },
    })
  })
})
