import type { Stripe } from 'stripe'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import * as route from '@/app/api/stripe/webhook/route'
import { createNodePrismaClient } from '@/lib/db'
import { calculateGiftEndDate } from '@/lib/gift-subscription'
import type { WebhookHandlerDependencies } from '@/lib/stripe/webhook'
import { createWebhookHandler } from '@/lib/stripe/webhook'

import { apiRequest } from '../api-fixtures'
import {
  configureWebhook,
  postBody,
  postEvent,
  stripeEvent,
  webhookTransaction,
} from './webhook-fixtures'

const eventObject = {
  customer: 'cus_test',
  id: 'object_test',
  items: { data: [] },
  lines: { data: [] },
  status_transitions: { marked_uncollectible_at: null, paid_at: null, voided_at: null },
}

describe('Stripe webhook handler', () => {
  beforeEach(() => {
    configureWebhook()
  })

  it('reads the raw HTTP body for signature verification', async () => {
    // Parsing and serializing this again would change its spacing, escapes and number format.
    const res = await postBody(
      '{ "type": "payment_method.attached",\n\t"id": "evt_\\u00e9\u{1F389}", "amount": 1.0 }\n',
    )
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toStrictEqual({ received: true })
  })

  it('accepts only POST, so Next answers 405 for the rest', () => {
    expect(Object.keys(route)).toStrictEqual(['POST'])
  })

  it('rejects unsigned requests', async () => {
    const res = await route.POST(apiRequest('/api/stripe/webhook', { method: 'POST' }))
    expect(res.status).toBe(400)
    await expect(res.json()).resolves.toStrictEqual({ error: 'Webhook configuration error' })
  })

  it('rejects requests without a configured signing secret', async () => {
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', '')
    const res = await route.POST(
      apiRequest('/api/stripe/webhook', {
        headers: { 'stripe-signature': 'signature' },
        method: 'POST',
      }),
    )
    expect(res.status).toBe(400)
    await expect(res.json()).resolves.toStrictEqual({ error: 'Webhook configuration error' })
  })

  it('rejects invalid signatures', async () => {
    const res = await postBody('{}', 'invalid-signature')
    expect(res.status).toBe(400)
    await expect(res.json()).resolves.toStrictEqual({ error: 'Webhook verification failed' })
  })

  it('rejects a correctly signed but malformed body', async () => {
    const res = await postBody('{invalid')
    expect(res.status).toBe(400)
    await expect(res.json()).resolves.toStrictEqual({ error: 'Webhook verification failed' })
  })

  it('acknowledges unrelated signed events without opening a transaction', async () => {
    const { transaction } = webhookTransaction()
    const res = await postEvent('payment_method.attached', { id: 'pm_unused' })
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toStrictEqual({ received: true })
    expect(transaction).not.toHaveBeenCalled()
  })

  it('acknowledges a duplicate delivery without issuing a second receipt', async () => {
    const { findReceipt, receipt, saveReceipt } = webhookTransaction()
    findReceipt.mockResolvedValue(receipt)
    const res = await postEvent('checkout.session.completed', { id: 'cs_duplicate' })
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toStrictEqual({
      processed: true,
      processedAt: receipt.processedAt.toISOString(),
      received: true,
      skipped: true,
    })
    expect(saveReceipt).not.toHaveBeenCalled()
  })

  it('returns 500 when the real checkout processor rejects missing user metadata', async () => {
    const { transaction } = webhookTransaction()
    const res = await postEvent('checkout.session.completed', { id: 'cs_bad' })
    expect(transaction).toHaveBeenCalledOnce()
    expect(res.status).toBe(500)
    await expect(res.json()).resolves.toStrictEqual({
      error: 'Webhook processing failed',
      received: true,
    })
  })

  it('lets Stripe retry after a transaction timeout and acknowledges the next delivery', async () => {
    const { transaction, saveReceipt } = webhookTransaction()
    transaction.mockRejectedValueOnce(new Error('Transaction timed out'))
    const rejected = await postEvent('invoice.voided', eventObject)
    expect(rejected.status).toBe(500)
    await expect(rejected.json()).resolves.toStrictEqual({
      error: 'Webhook processing failed',
      received: true,
    })
    const accepted = await postEvent('invoice.voided', eventObject)
    expect(accepted.status).toBe(200)
    await expect(accepted.json()).resolves.toStrictEqual({ processed: true, received: true })
    expect(saveReceipt).toHaveBeenCalledOnce()
  })

  const tx = createNodePrismaClient()
  const eventTypes: Stripe.Event.Type[] = [
    'customer.subscription.created',
    'customer.subscription.updated',
    'customer.subscription.deleted',
    'customer.deleted',
    'invoice.payment_succeeded',
    'invoice.payment_failed',
    'invoice.paid',
    'invoice.overdue',
    'invoice.marked_uncollectible',
    'checkout.session.completed',
    'charge.succeeded',
    'charge.refunded',
  ]

  it.each(eventTypes)('dispatches verified %s events in the supplied transaction', async (type) => {
    vi.stubEnv('VERCEL_ENV', 'development')
    const event = stripeEvent(type, eventObject)
    const processWebhookEvent = vi
      .fn<WebhookHandlerDependencies['processWebhookEvent']>()
      .mockResolvedValue()
    const receive = createWebhookHandler({
      processWebhookEvent,
      verifyWebhook: vi
        .fn<WebhookHandlerDependencies['verifyWebhook']>()
        .mockResolvedValue({ event }),
      withTransaction: async (operation) => await operation(tx),
    })
    const res = await receive(apiRequest('/api/stripe/webhook', { method: 'POST' }))
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toStrictEqual({ processed: true, received: true })
    expect(processWebhookEvent).toHaveBeenCalledExactlyOnceWith(event, tx)
  })

  describe('Gift subscription date calculation', () => {
    it('should correctly calculate monthly gift subscription end dates', () => {
      // Test with a regular date
      const startDate = new Date('2025-03-15T00:00:00Z')
      const endDate = calculateGiftEndDate('monthly', 1, startDate)
      expect(endDate.toISOString()).toBe('2025-04-15T00:00:00.000Z')

      // Test with multiple months
      const endDate2 = calculateGiftEndDate('monthly', 3, startDate)
      expect(endDate2.toISOString()).toBe('2025-06-15T00:00:00.000Z')
    })

    it('should correctly calculate annual gift subscription end dates', () => {
      const startDate = new Date('2025-03-15T00:00:00Z')
      const endDate = calculateGiftEndDate('annual', 1, startDate)
      expect(endDate.toISOString()).toBe('2026-03-15T00:00:00.000Z')

      // Test with multiple years
      const endDate2 = calculateGiftEndDate('annual', 2, startDate)
      expect(endDate2.toISOString()).toBe('2027-03-15T00:00:00.000Z')
    })

    it.each([
      ['2025-01-31', '2025-02-28'],
      ['2024-01-31', '2024-02-29'],
    ])('clamps %s to %s at month end', (start, end) => {
      expect(calculateGiftEndDate('monthly', 1, new Date(start))).toStrictEqual(new Date(end))
    })

    it('should handle existing trial subscriptions correctly', () => {
      // Simulate a trial end date
      const trialEndDate = new Date('2025-05-01T17:14:40Z')

      // Add a 1-month gift subscription on top of the trial
      const endDate = calculateGiftEndDate('monthly', 1, trialEndDate)
      expect(endDate.toISOString()).toBe('2025-06-01T17:14:40.000Z')
    })

    it('should handle multiple gift subscriptions correctly', () => {
      // Simulate an existing gift subscription end date
      const existingGiftEndDate = new Date('2025-04-15T15:22:58Z')

      // Add another 1-month gift subscription
      const endDate = calculateGiftEndDate('monthly', 1, existingGiftEndDate)
      expect(endDate.toISOString()).toBe('2025-05-15T15:22:58.000Z')

      // Add a 1-year gift subscription to an existing monthly gift
      const endDate2 = calculateGiftEndDate('annual', 1, existingGiftEndDate)
      expect(endDate2.toISOString()).toBe('2026-04-15T15:22:58.000Z')
    })

    it('should handle grace period correctly', () => {
      // Define grace period end date (April 30, 2025)
      const gracePeriodEnd = new Date('2025-04-30T23:59:59.999Z')

      // Test that gift subscription extends from grace period end
      const endDate = calculateGiftEndDate('monthly', 1, gracePeriodEnd)
      expect(endDate.toISOString()).toBe('2025-05-30T23:59:59.999Z')

      // Test with multiple months
      const endDate2 = calculateGiftEndDate('monthly', 3, gracePeriodEnd)
      expect(endDate2.toISOString()).toBe('2025-07-30T23:59:59.999Z')

      // Test with annual subscription
      const endDate3 = calculateGiftEndDate('annual', 1, gracePeriodEnd)
      expect(endDate3.toISOString()).toBe('2026-04-30T23:59:59.999Z')
    })
  })
})
