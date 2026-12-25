import type { OpenNodeCharge } from '@prisma/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'
import { processConfirmedOpenNodePayment } from '@/lib/opennode-payment'

import { mockInvoicePayment } from './crypto-payment-fixtures'

const baseCharge: OpenNodeCharge = {
  amount: 99,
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

const paidInvoice = {
  customer: 'cus_1',
  id: 'in_1',
  metadata: {
    isCryptoPayment: 'true',
    paymentProvider: 'opennode',
    userId: 'user_1',
  },
  status: 'paid' as const,
}

const setup = () => {
  const update = vi.spyOn(prisma.openNodeCharge, 'update').mockResolvedValue(baseCharge)
  return { ...mockInvoicePayment(), update }
}

describe(processConfirmedOpenNodePayment, () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('marks an open Stripe invoice paid and runs the invoice handler', async () => {
    const mocks = setup()
    mocks.retrieve.mockResolvedValue({
      ...paidInvoice,
      status: 'open',
    })
    mocks.pay.mockResolvedValue(paidInvoice)

    const result = await processConfirmedOpenNodePayment(baseCharge, 'paid')

    expect(result.reason).toBe('processed')
    expect(mocks.pay).toHaveBeenCalledWith(
      'in_1',
      { paid_out_of_band: true },
      { idempotencyKey: 'charge_1' },
    )
    expect(mocks.handleInvoiceEvent).toHaveBeenCalledWith(paidInvoice, mocks.tx)
    const lastWebhookAt: unknown = expect.any(Date)
    const metadata: unknown = expect.objectContaining({
      chargeId: 'charge_1',
      invoiceId: 'in_1',
      processedSuccessfully: true,
    })
    expect(mocks.update).toHaveBeenLastCalledWith({
      data: { lastWebhookAt, metadata },
      where: { openNodeChargeId: 'charge_1' },
    })
  })

  it('skips work that was already processed successfully', async () => {
    const mocks = setup()
    const processedCharge: OpenNodeCharge = {
      ...baseCharge,
      lastWebhookAt: new Date('2026-04-29T20:01:00.000Z'),
      metadata: { processedSuccessfully: true },
      status: 'paid',
    }

    const result = await processConfirmedOpenNodePayment(processedCharge, 'paid')

    expect(result.reason).toBe('already_processed')
    expect(mocks.pay).not.toHaveBeenCalled()
    expect(mocks.handleInvoiceEvent).not.toHaveBeenCalled()
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('handles an invoice that Stripe already marked paid', async () => {
    const mocks = setup()
    mocks.retrieve.mockResolvedValue(paidInvoice)

    const result = await processConfirmedOpenNodePayment(baseCharge, 'confirmed')

    expect(result.reason).toBe('processed')
    expect(mocks.pay).not.toHaveBeenCalled()
    expect(mocks.handleInvoiceEvent).toHaveBeenCalledWith(paidInvoice, mocks.tx)
  })

  it('allows slow Stripe calls 30 seconds before rolling back the credit', async () => {
    const mocks = setup()
    mocks.retrieve.mockResolvedValue(paidInvoice)

    await processConfirmedOpenNodePayment(baseCharge, 'paid')

    expect(mocks.transaction).toHaveBeenCalledExactlyOnceWith(
      expect.any(Function),
      expect.objectContaining({ timeout: 30_000 }),
    )
  })
})
