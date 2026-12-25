import type { NowPaymentsInvoice } from '@prisma/client'
import { getCurrentScope } from '@sentry/nextjs'
import { afterEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'
import type { NowPaymentsPaymentStatus } from '@/lib/nowpayments'
import { processConfirmedNowPaymentsPayment } from '@/lib/nowpayments-payment'

import { mockInvoicePayment } from './crypto-payment-fixtures'

const baseInvoice: NowPaymentsInvoice = {
  actuallyPaid: null,
  createdAt: new Date('2026-05-18T00:00:00.000Z'),
  hostedInvoiceUrl: 'https://nowpayments.io/payment/?iid=np_inv_1',
  id: 'row_1',
  lastWebhookAt: null,
  metadata: {},
  nowPaymentsId: 'np_inv_1',
  payAmount: null,
  payCurrency: null,
  paymentId: null,
  priceAmount: 13,
  priceCurrency: 'usd',
  status: 'waiting',
  stripeCustomerId: 'cus_1',
  stripeInvoiceId: 'in_1',
  updatedAt: new Date('2026-05-18T00:00:00.000Z'),
  userId: 'user_1',
}

const basePayment: NowPaymentsPaymentStatus = {
  actually_paid: 13.05,
  created_at: '2026-05-18T00:05:00.000Z',
  invoice_id: 1234,
  order_description: 'Dotabod monthly subscription',
  order_id: 'in_1',
  outcome_amount: 13,
  outcome_currency: 'usdttrc20',
  pay_address: 'TXYZ',
  pay_amount: 13.05,
  pay_currency: 'usdttrc20',
  payment_id: 9999,
  payment_status: 'finished',
  price_amount: 13,
  price_currency: 'usd',
  purchase_id: 1,
  updated_at: '2026-05-18T00:06:00.000Z',
}

const paidInvoice = {
  customer: 'cus_1',
  id: 'in_1',
  metadata: { isCryptoPayment: 'true', paymentProvider: 'nowpayments' },
  status: 'paid' as const,
}

const setup = () => {
  vi.stubEnv('NOWPAYMENTS_API_KEY', 'test-api-key')
  vi.stubEnv('NOWPAYMENTS_IPN_SECRET', 'test-ipn-secret')
  const update = vi.spyOn(prisma.nowPaymentsInvoice, 'update').mockResolvedValue(baseInvoice)
  vi.spyOn(getCurrentScope(), 'captureMessage').mockReturnValue('test-message')
  return { ...mockInvoicePayment(), update }
}

describe(processConfirmedNowPaymentsPayment, () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('marks an open Stripe invoice paid and runs the invoice handler', async () => {
    const mocks = setup()
    mocks.retrieve.mockResolvedValue({ ...paidInvoice, status: 'open' })
    mocks.pay.mockResolvedValue(paidInvoice)

    const result = await processConfirmedNowPaymentsPayment(baseInvoice, basePayment)

    expect(result).toStrictEqual({
      processed: true,
      reason: 'processed',
      stripeInvoiceMarkedPaid: true,
      subscriptionCreated: true,
    })
    expect(mocks.pay).toHaveBeenCalledWith(
      'in_1',
      { paid_out_of_band: true },
      { idempotencyKey: 'nowpayments-np_inv_1' },
    )
    expect(mocks.handleInvoiceEvent).toHaveBeenCalledWith(paidInvoice, mocks.tx)
    const lastWebhookAt: unknown = expect.any(Date)
    const metadata: unknown = expect.objectContaining({
      invoiceId: 'in_1',
      nowPaymentsId: 'np_inv_1',
      paymentId: '9999',
      processedSuccessfully: true,
    })
    const data: unknown = expect.objectContaining({
      lastWebhookAt,
      metadata,
      payCurrency: 'usdttrc20',
      paymentId: '9999',
      status: 'finished',
    })
    expect(mocks.update).toHaveBeenCalledExactlyOnceWith({
      data,
      where: { nowPaymentsId: 'np_inv_1' },
    })
  })

  it('does not flip status to finished when Stripe work fails', async () => {
    const mocks = setup()
    mocks.retrieve.mockResolvedValue({ id: 'in_1', status: 'open' })
    mocks.pay.mockResolvedValue({ id: 'in_1', status: 'paid' })
    mocks.handleInvoiceEvent.mockResolvedValue(false)

    await expect(processConfirmedNowPaymentsPayment(baseInvoice, basePayment)).rejects.toThrow(
      'Invoice handler returned false for in_1',
    )

    // Failure update should NOT set status — it must only record metadata so the
    // Row remains at its prior status for the next webhook to retry against.
    const failureCall = mocks.update.mock.calls.at(-1)?.[0]
    expect(failureCall?.data?.status).toBeUndefined()
    expect(failureCall?.data?.metadata).toMatchObject({ processedSuccessfully: false })
  })

  it('skips work that was already processed successfully', async () => {
    const mocks = setup()
    const processed: NowPaymentsInvoice = {
      ...baseInvoice,
      lastWebhookAt: new Date('2026-05-18T01:00:00.000Z'),
      metadata: { processedSuccessfully: true },
      status: 'finished',
    }
    const result = await processConfirmedNowPaymentsPayment(processed, basePayment)

    expect(result.reason).toBe('already_processed')
    expect(mocks.pay).not.toHaveBeenCalled()
    expect(mocks.handleInvoiceEvent).not.toHaveBeenCalled()
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('skips an unconfirmed status without touching Stripe', async () => {
    const mocks = setup()
    const result = await processConfirmedNowPaymentsPayment(baseInvoice, {
      ...basePayment,
      payment_status: 'waiting',
    })
    expect(result.reason).toBe('not_confirmed')
    expect(mocks.retrieve).not.toHaveBeenCalled()
  })

  it('handles an invoice that Stripe already marked paid', async () => {
    const mocks = setup()
    mocks.retrieve.mockResolvedValue(paidInvoice)

    const result = await processConfirmedNowPaymentsPayment(baseInvoice, basePayment)

    expect(result.reason).toBe('processed')
    expect(result.stripeInvoiceMarkedPaid).toBeFalsy()
    expect(mocks.pay).not.toHaveBeenCalled()
    expect(mocks.handleInvoiceEvent).toHaveBeenCalledWith(paidInvoice, mocks.tx)
  })

  it('reports no subscription when nothing was credited for this invoice', async () => {
    const mocks = setup()
    mocks.retrieve.mockResolvedValue(paidInvoice)
    mocks.findFirst.mockResolvedValue(null)

    const result = await processConfirmedNowPaymentsPayment(baseInvoice, basePayment)

    expect(result.reason).toBe('processed')
    expect(result.subscriptionCreated).toBeFalsy()
    expect(mocks.findFirst).toHaveBeenCalledExactlyOnceWith({
      select: { id: true },
      where: {
        OR: [
          { stripeSubscriptionId: 'crypto_opennode_in_1' },
          { metadata: { equals: 'in_1', path: ['openNodeInvoiceId'] } },
          { metadata: { equals: 'in_1', path: ['lastRenewalInvoiceId'] } },
          { metadata: { equals: 'in_1', path: ['previousRenewalInvoiceId'] } },
        ],
      },
    })
  })

  it('writes failure metadata and rethrows when the invoice handler fails', async () => {
    const mocks = setup()
    mocks.retrieve.mockResolvedValue({ id: 'in_1', status: 'open' })
    mocks.pay.mockResolvedValue({ id: 'in_1', status: 'paid' })
    mocks.handleInvoiceEvent.mockResolvedValue(false)

    await expect(processConfirmedNowPaymentsPayment(baseInvoice, basePayment)).rejects.toThrow(
      /Invoice handler returned false/u,
    )

    const lastError: unknown = expect.stringContaining('Invoice handler returned false')
    const metadata: unknown = expect.objectContaining({ lastError, processedSuccessfully: false })
    expect(mocks.update).toHaveBeenLastCalledWith({
      data: { metadata },
      where: { nowPaymentsId: 'np_inv_1' },
    })
  })

  it('allows slow Stripe calls 30 seconds before rolling back the credit', async () => {
    const mocks = setup()
    mocks.retrieve.mockResolvedValue(paidInvoice)

    await processConfirmedNowPaymentsPayment(baseInvoice, basePayment)

    expect(mocks.transaction).toHaveBeenCalledExactlyOnceWith(
      expect.any(Function),
      expect.objectContaining({ timeout: 30_000 }),
    )
  })
})
