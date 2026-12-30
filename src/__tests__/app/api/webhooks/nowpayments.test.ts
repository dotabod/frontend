import crypto from 'node:crypto'

import type { NowPaymentsInvoice, Prisma } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'
import { sortObject } from '@/lib/nowpayments'

import { apiRequest } from '../api-fixtures'

type InvoiceLookup = Pick<NowPaymentsInvoice, 'nowPaymentsId' | 'status' | 'stripeInvoiceId'>

const secret = crypto.randomUUID()
vi.stubEnv('NOWPAYMENTS_API_KEY', 'test-api-key')
vi.stubEnv('NOWPAYMENTS_IPN_SECRET', secret)
vi.stubEnv('VERCEL_ENV', 'production')

const payments = await import('@/lib/nowpayments-payment')
const route = await import('@/app/api/webhooks/nowpayments/route')

type TestPayload = typeof finishedBody | { foo: string } | { order_id: string }
const sign = function sign(body: TestPayload): string {
  return crypto
    .createHmac('sha512', secret)
    .update(JSON.stringify(sortObject(body)))
    .digest('hex')
}

const buildReq = function buildReq(body: TestPayload, signature?: string) {
  return apiRequest('/api/webhooks/nowpayments', {
    body,
    headers: signature === undefined ? {} : { 'x-nowpayments-sig': signature },
    method: 'POST',
  })
}

const finishedBody = {
  actually_paid: 13.05,
  invoice_id: 4242,
  order_id: 'in_1',
  pay_address: 'TXYZ',
  pay_amount: 13.05,
  pay_currency: 'usdttrc20',
  payment_id: 9999,
  payment_status: 'finished',
  price_amount: 13,
  price_currency: 'usd',
}

describe('POST /api/webhooks/nowpayments', () => {
  const invoiceRecords: {
    findUnique: (args: Prisma.NowPaymentsInvoiceFindUniqueArgs) => Promise<InvoiceLookup | null>
  } = prisma.nowPaymentsInvoice
  const findUnique = vi.spyOn(invoiceRecords, 'findUnique')
  const processConfirmedNowPaymentsPayment = vi.spyOn(
    payments,
    'processConfirmedNowPaymentsPayment',
  )

  beforeEach(() => {
    vi.stubEnv('NOWPAYMENTS_API_KEY', 'test-api-key')
    vi.stubEnv('NOWPAYMENTS_IPN_SECRET', secret)
    vi.stubEnv('VERCEL_ENV', 'production')
  })

  it('accepts only POST, so Next answers 405 for the rest', () => {
    expect(Object.keys(route).toSorted()).toStrictEqual(['POST', 'runtime'])
  })

  it('rejects a form body, even with a valid signature', async () => {
    const form = { order_id: 'in_1' }
    const request = apiRequest('/api/webhooks/nowpayments', {
      body: new URLSearchParams(form),
      headers: { 'x-nowpayments-sig': sign(form) },
      method: 'POST',
    })
    const response = await route.POST(request)
    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toStrictEqual({ error: 'Invalid webhook body' })
  })

  it('rejects an invalid signature in production', async () => {
    const response = await route.POST(buildReq(finishedBody, 'deadbeef'))
    expect(response.status).toBe(400)
    expect(processConfirmedNowPaymentsPayment).not.toHaveBeenCalled()
  })

  it('rejects a request with no signature header', async () => {
    const response = await route.POST(buildReq(finishedBody))
    expect(response.status).toBe(400)
  })

  it('rejects an invalid signature on Vercel preview deployments (not just production)', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('VERCEL_ENV', 'preview')
    const response = await route.POST(buildReq(finishedBody, 'deadbeef'))
    expect(response.status).toBe(400)
    expect(processConfirmedNowPaymentsPayment).not.toHaveBeenCalled()
  })

  it('returns 200 OK for a signed but malformed payload missing required fields', async () => {
    const bad = { foo: 'bar' }
    const sig = sign(bad)
    const response = await route.POST(buildReq(bad, sig))
    expect(response.status).toBe(200)
    expect(findUnique).not.toHaveBeenCalled()
  })

  it('returns 200 and ignores when the invoice is unknown', async () => {
    findUnique.mockResolvedValue(null)
    const response = await route.POST(buildReq(finishedBody, sign(finishedBody)))
    expect(response.status).toBe(200)
    expect(processConfirmedNowPaymentsPayment).not.toHaveBeenCalled()
  })

  it('processes a finished payment', async () => {
    const invoice = { nowPaymentsId: 'np_inv_1', status: 'waiting', stripeInvoiceId: 'in_1' }
    findUnique.mockResolvedValue(invoice)
    processConfirmedNowPaymentsPayment.mockResolvedValue({
      processed: true,
      reason: 'processed',
      stripeInvoiceMarkedPaid: true,
      subscriptionCreated: true,
    })

    const response = await route.POST(buildReq(finishedBody, sign(finishedBody)))

    expect(response.status).toBe(200)
    expect(processConfirmedNowPaymentsPayment).toHaveBeenCalledWith(
      invoice,
      expect.objectContaining({ payment_id: 9999, payment_status: 'finished' }),
    )
  })

  it('returns 500 when payment processing throws so NOWPayments retries', async () => {
    const invoice = { nowPaymentsId: 'np_inv_1', status: 'waiting', stripeInvoiceId: 'in_1' }
    findUnique.mockResolvedValue(invoice)
    processConfirmedNowPaymentsPayment.mockRejectedValue(new Error('boom'))

    const response = await route.POST(buildReq(finishedBody, sign(finishedBody)))

    expect(response.status).toBe(500)
  })
})
