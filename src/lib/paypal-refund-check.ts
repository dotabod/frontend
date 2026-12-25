import { SubscriptionStatus } from '@prisma/client'
import { captureException, captureMessage } from '@sentry/nextjs'
import { z } from 'zod'

import prisma from '@/lib/db'
import { getCapture, listPayments } from '@/lib/paypal'
import { revokeLifetimeOrder, revokeSubscriptionPayment } from '@/lib/paypal-subscriptions'
import { billingMetadata } from '@/lib/stripe/utils/billing-facts'

const DAY_MS = 24 * 60 * 60 * 1000
// PayPal refunds and disputes start within 180 days of a payment. Disputes can run on after that.
const ORDER_CHECK_DAYS = 365
const BATCH_SIZE = 20
// Set this to the release date. Refunds of earlier payments may have been goodwill, so this check
// only reports them.
const ENFORCED_FROM = new Date('2026-12-26T00:00:00.000Z')

// Ends the access, or reports the match without customer details when the payment is too old.
const enforce = async function enforce(paidAt: Date, revoke: () => Promise<void>): Promise<void> {
  if (paidAt >= ENFORCED_FROM) {
    await revoke()
    return
  }
  captureMessage('PayPal refund from before the refund check started. Access was kept.', {
    fingerprint: ['paypal-refund-before-check'],
    level: 'warning',
  })
}

const checkSubscriptions = async function checkSubscriptions(checkedBefore: Date) {
  const agreements = await prisma.payPalSubscription.findMany({
    orderBy: { lastWebhookAt: 'asc' },
    select: { metadata: true, paypalSubscriptionId: true },
    take: BATCH_SIZE,
    where: {
      lastWebhookAt: { lt: checkedBefore },
      user: {
        subscription: {
          some: {
            status: SubscriptionStatus.ACTIVE,
            stripeSubscriptionId: { startsWith: 'paypal_' },
          },
        },
      },
    },
  })
  return agreements.map(({ metadata, paypalSubscriptionId }) => async () => {
    // Marked first, so one that keeps failing waits a day instead of blocking the rest.
    await prisma.payPalSubscription.updateMany({
      data: { lastWebhookAt: new Date() },
      where: { paypalSubscriptionId },
    })
    const payments = await listPayments(
      paypalSubscriptionId,
      z.string().catch('monthly').parse(billingMetadata(metadata).priceType),
    )
    const latest = payments.find(({ outcome }) => outcome !== 'failed')
    if (latest?.outcome === 'refunded') {
      await enforce(latest.paidAt, async () => {
        await revokeSubscriptionPayment(paypalSubscriptionId, latest.paidAt)
      })
    }
  })
}

const checkLifetimeOrders = async function checkLifetimeOrders(checkedBefore: Date) {
  const orders = await prisma.payPalOrder.findMany({
    orderBy: { lastWebhookAt: 'asc' },
    select: { captureId: true, createdAt: true, id: true, userId: true },
    take: BATCH_SIZE,
    where: {
      captureId: { not: null },
      createdAt: { gt: new Date(Date.now() - ORDER_CHECK_DAYS * DAY_MS) },
      lastWebhookAt: { lt: checkedBefore },
      status: 'COMPLETED',
    },
  })
  return orders.map(({ captureId, createdAt, id, userId }) => async () => {
    await prisma.payPalOrder.updateMany({ data: { lastWebhookAt: new Date() }, where: { id } })
    const capture = captureId === null ? null : await getCapture(captureId)
    if (capture?.status === 'REFUNDED') {
      await enforce(createdAt, async () => {
        await revokeLifetimeOrder({ id, userId })
      })
    }
  })
}

/**
 * Asks PayPal once a day about payments that still give access. PayPal stops resending a webhook
 * after three days, so this finds a refund whose webhook never got through.
 */
export const checkPaypalRefunds = async function checkPaypalRefunds(): Promise<void> {
  const checkedBefore = new Date(Date.now() - DAY_MS)
  const checks = [
    ...(await checkSubscriptions(checkedBefore)),
    ...(await checkLifetimeOrders(checkedBefore)),
  ]
  const results = await Promise.allSettled(
    checks.map(async (check) => {
      await check()
    }),
  )
  for (const result of results) {
    if (result.status === 'rejected') {
      captureException(result.reason)
    }
  }
}
