import type { Subscription } from '@prisma/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import prisma from '@/lib/db'
import { featureFlags } from '@/lib/feature-flags'

import { createApiMocks } from '../api-fixtures'
import {
  configureCheckout,
  createInvoice,
  deleteInvoice,
  finalizeInvoice,
  findInvoice,
  retrieveInvoice,
  saveInvoice,
} from './checkout-fixture'

const { apiSession, getServerSession } = await import('../session-fixture')
const { default: handler } = await import('@/pages/api/stripe/crypto-invoice')
const cryptoInvoiceResponseSchema = z.object({ url: z.string().url() })
const buildReq = () => createApiMocks({ method: 'POST' })
const subscriptions: {
  findFirst: () => Promise<Pick<
    Subscription,
    'metadata' | 'status' | 'stripePriceId' | 'userId'
  > | null>
} = prisma.subscription
const findSubscription = vi.spyOn(subscriptions, 'findFirst')

const cryptoSubscription: Pick<Subscription, 'metadata' | 'status' | 'stripePriceId' | 'userId'> = {
  metadata: {
    isCryptoPayment: 'true',
    renewalInvoiceId: 'in_renew_1',
  },
  status: 'ACTIVE',
  stripePriceId: 'price_mo',
  userId: 'user_1',
}

describe('POST /api/stripe/crypto-invoice', () => {
  beforeEach(() => {
    configureCheckout()
    saveInvoice.mockResolvedValue({})
    deleteInvoice.mockResolvedValue({})
    getServerSession.mockResolvedValue(apiSession({ id: 'user_1', isImpersonating: false }))
    findSubscription.mockResolvedValue(cryptoSubscription)
  })

  afterEach(() => {
    featureFlags.enableCryptoPayments = true
  })

  it('returns the cached NOWPayments invoice URL when one already exists in a payable state', async () => {
    findInvoice.mockResolvedValue({
      hostedInvoiceUrl: 'https://nowpayments.io/payment/?iid=existing',
      status: 'waiting',
    })
    retrieveInvoice.mockResolvedValue({ id: 'in_renew_1', status: 'open' })

    const { req, res } = buildReq()
    await handler(req, res)

    expect(res._getStatusCode()).toBe(200)
    expect(cryptoInvoiceResponseSchema.parse(res._getJSONData()).url).toBe(
      'https://nowpayments.io/payment/?iid=existing',
    )
    expect(createInvoice).not.toHaveBeenCalled()
  })

  it('discards a terminal-state cached invoice and creates a fresh one', async () => {
    findInvoice.mockResolvedValue({
      hostedInvoiceUrl: 'https://nowpayments.io/payment/?iid=stale',
      status: 'expired',
    })
    retrieveInvoice.mockResolvedValue({
      amount_remaining: 1300,
      currency: 'usd',
      customer: 'cus_1',
      id: 'in_renew_1',
      status: 'open',
    })
    createInvoice.mockResolvedValue({
      id: 6666,
      invoice_url: 'https://nowpayments.io/payment/?iid=replacement',
    })

    const { req, res } = buildReq()
    await handler(req, res)

    expect(deleteInvoice).toHaveBeenCalledWith({
      where: { stripeInvoiceId: 'in_renew_1' },
    })
    expect(res._getStatusCode()).toBe(200)
    expect(cryptoInvoiceResponseSchema.parse(res._getJSONData()).url).toBe(
      'https://nowpayments.io/payment/?iid=replacement',
    )
  })

  it('creates a fresh NOWPayments invoice when none exists for this renewal', async () => {
    findInvoice.mockResolvedValue(null)
    retrieveInvoice.mockResolvedValue({
      amount_remaining: 1300,
      currency: 'usd',
      customer: 'cus_1',
      id: 'in_renew_1',
      status: 'open',
    })
    createInvoice.mockResolvedValue({
      id: 5555,
      invoice_url: 'https://nowpayments.io/payment/?iid=fresh',
    })

    const { req, res } = buildReq()
    await handler(req, res)

    expect(res._getStatusCode()).toBe(200)
    expect(cryptoInvoiceResponseSchema.parse(res._getJSONData()).url).toBe(
      'https://nowpayments.io/payment/?iid=fresh',
    )
    expect(createInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        ipn_callback_url: 'https://dotabod.com/api/webhooks/nowpayments',
        order_id: 'in_renew_1',
        price_amount: 13,
        price_currency: 'usd',
      }),
    )
    expect(saveInvoice.mock.calls[0][0].data).toMatchObject({
      hostedInvoiceUrl: 'https://nowpayments.io/payment/?iid=fresh',
      nowPaymentsId: '5555',
      stripeInvoiceId: 'in_renew_1',
      userId: 'user_1',
    })
  })

  it('finalizes a draft renewal invoice before creating the NOWPayments invoice', async () => {
    findInvoice.mockResolvedValue(null)
    retrieveInvoice.mockResolvedValue({
      amount_remaining: 1300,
      currency: 'usd',
      customer: 'cus_1',
      id: 'in_renew_1',
      status: 'draft',
    })
    finalizeInvoice.mockResolvedValue({
      amount_remaining: 1300,
      currency: 'usd',
      customer: 'cus_1',
      id: 'in_renew_1',
      status: 'open',
    })
    createInvoice.mockResolvedValue({
      id: 5556,
      invoice_url: 'https://nowpayments.io/payment/?iid=fresh2',
    })

    const { req, res } = buildReq()
    await handler(req, res)

    expect(finalizeInvoice).toHaveBeenCalledWith('in_renew_1')
    expect(res._getStatusCode()).toBe(200)
    expect(cryptoInvoiceResponseSchema.parse(res._getJSONData()).url).toBe(
      'https://nowpayments.io/payment/?iid=fresh2',
    )
  })

  it('rejects a void or uncollectible invoice', async () => {
    findInvoice.mockResolvedValue(null)
    retrieveInvoice.mockResolvedValue({ id: 'in_renew_1', status: 'void' })

    const { req, res } = buildReq()
    await handler(req, res)

    expect(res._getStatusCode()).toBe(400)
    expect(createInvoice).not.toHaveBeenCalled()
  })

  it('rejects a void Stripe invoice even when a reusable cached NOWPayments row exists', async () => {
    findInvoice.mockResolvedValue({
      hostedInvoiceUrl: 'https://nowpayments.io/payment/?iid=cached',
      status: 'waiting',
    })
    retrieveInvoice.mockResolvedValue({ id: 'in_renew_1', status: 'void' })

    const { req, res } = buildReq()
    await handler(req, res)

    expect(res._getStatusCode()).toBe(400)
    expect(findInvoice).not.toHaveBeenCalled()
  })

  it('rejects impersonation', async () => {
    getServerSession.mockResolvedValue(apiSession({ id: 'user_1', isImpersonating: true }))
    const { req, res } = buildReq()
    await handler(req, res)
    expect(res._getStatusCode()).toBe(403)
  })

  it('blocks the request when the crypto feature flag is off', async () => {
    featureFlags.enableCryptoPayments = false
    const { req, res } = buildReq()
    await handler(req, res)
    expect(res._getStatusCode()).toBe(403)
  })
})
