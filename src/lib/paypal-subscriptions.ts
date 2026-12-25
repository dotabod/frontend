import { SubscriptionStatus, TransactionType } from '@prisma/client'
import type { PayPalOrder } from '@prisma/client'
import { z } from 'zod'

import prisma from '@/lib/db'
import { cancelSubscription, getSubscription } from '@/lib/paypal'
import type { PayPalCaptureResult } from '@/lib/paypal'
import { reportError } from '@/lib/report-error'
import { billingMetadata } from '@/lib/stripe/utils/billing-facts'

const nonemptyString = z.string().min(1)

const mapStatus = function mapStatus(paypalStatus: string): SubscriptionStatus {
  switch (paypalStatus) {
    case 'ACTIVE': {
      return SubscriptionStatus.ACTIVE
    }
    case 'SUSPENDED': {
      return SubscriptionStatus.PAST_DUE
    }
    case 'CANCELLED':
    case 'EXPIRED': {
      return SubscriptionStatus.CANCELED
    }
    default: {
      return SubscriptionStatus.INCOMPLETE
    }
  }
}

const computeFallbackPeriodEnd = function computeFallbackPeriodEnd(priceType: string): Date {
  const end = new Date()
  if (priceType === 'annual') {
    end.setFullYear(end.getFullYear() + 1)
  } else {
    end.setMonth(end.getMonth() + 1)
  }
  return end
}

export const syncPaypalSubscription = async function syncPaypalSubscription(
  paypalSubscriptionId: string,
): Promise<boolean> {
  const record = await prisma.payPalSubscription.findUnique({
    where: { paypalSubscriptionId },
  })
  if (!record) {
    reportError('PayPal subscription has no local record', null, { paypalSubscriptionId })
    return false
  }

  const details = await getSubscription(paypalSubscriptionId)
  const { userId } = record
  const metadata = billingMetadata(record.metadata)
  const priceType = nonemptyString.safeParse(metadata.priceType).data ?? 'monthly'
  const stripePriceId = nonemptyString.safeParse(metadata.stripePriceId).data ?? null
  const status = mapStatus(details.status)
  const stripeSubscriptionId = `paypal_${paypalSubscriptionId}`

  const currentPeriodEnd =
    details.nextBillingTime !== null && details.nextBillingTime !== ''
      ? new Date(details.nextBillingTime)
      : computeFallbackPeriodEnd(priceType)

  await prisma.$transaction(async (tx) => {
    await tx.payPalSubscription.update({
      data: {
        lastWebhookAt: new Date(),
        payerId: details.payerId ?? record.payerId,
        status: details.status,
      },
      where: { paypalSubscriptionId },
    })

    await tx.subscription.upsert({
      create: {
        cancelAtPeriodEnd: false,
        currentPeriodEnd,
        metadata: {
          paymentProvider: 'paypal',
          paypalSubscriptionId,
          priceType,
        },
        status,
        stripePriceId,
        stripeSubscriptionId,
        tier: 'PRO',
        transactionType: TransactionType.RECURRING,
        userId,
      },
      update: {
        currentPeriodEnd,
        metadata: {
          paymentProvider: 'paypal',
          paypalSubscriptionId,
          priceType,
        },
        status,
        stripePriceId,
        updatedAt: new Date(),
      },
      where: { stripeSubscriptionId },
    })
  })

  return true
}

export const markPaypalSubscriptionInactive = async function markPaypalSubscriptionInactive(
  paypalSubscriptionId: string,
  status: SubscriptionStatus,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.payPalSubscription.updateMany({
      data: { lastWebhookAt: new Date(), status },
      where: { paypalSubscriptionId },
    })
    await tx.subscription.updateMany({
      data: { status, updatedAt: new Date() },
      where: { stripeSubscriptionId: `paypal_${paypalSubscriptionId}` },
    })
  })
}

// Lifetime access replaces a recurring plan, so PayPal must stop charging for it.
const stopRecurringPlans = async function stopRecurringPlans(userId: string): Promise<void> {
  const plans = await prisma.subscription.findMany({
    select: { id: true, stripeSubscriptionId: true },
    where: {
      NOT: { status: SubscriptionStatus.CANCELED },
      stripeSubscriptionId: { startsWith: 'paypal_' },
      transactionType: TransactionType.RECURRING,
      // An old return link can be opened again after lifetime access has ended.
      user: {
        subscription: {
          some: {
            status: SubscriptionStatus.ACTIVE,
            transactionType: TransactionType.LIFETIME,
          },
        },
      },
      userId,
    },
  })
  await Promise.all(
    plans.map(async ({ id, stripeSubscriptionId }) => {
      const paypalSubscriptionId = (stripeSubscriptionId ?? '').slice('paypal_'.length)
      try {
        await cancelSubscription(paypalSubscriptionId, 'Replaced by lifetime access')
        await prisma.subscription.updateMany({
          data: {
            cancelAtPeriodEnd: true,
            status: SubscriptionStatus.CANCELED,
            updatedAt: new Date(),
          },
          where: { id },
        })
      } catch (error) {
        // PayPal may still be billing, so the plan has to stay on record.
        reportError('Failed to cancel PayPal subscription', error, { paypalSubscriptionId })
      }
    }),
  )
}

export const completeLifetimeOrder = async function completeLifetimeOrder(
  order: PayPalOrder,
  capture: PayPalCaptureResult,
): Promise<void> {
  const metadata = billingMetadata(order.metadata)
  const stripePriceId = nonemptyString.safeParse(metadata.stripePriceId).data ?? null

  await prisma.$transaction(async (tx) => {
    // Skip if the user already has an active lifetime purchase (idempotency).
    const existingLifetime = await tx.subscription.findFirst({
      select: { id: true },
      where: {
        status: SubscriptionStatus.ACTIVE,
        transactionType: TransactionType.LIFETIME,
        userId: order.userId,
      },
    })

    if (!existingLifetime) {
      const farFuture = new Date()
      farFuture.setFullYear(farFuture.getFullYear() + 100)
      await tx.subscription.create({
        data: {
          cancelAtPeriodEnd: false,
          currentPeriodEnd: farFuture,
          metadata: {
            paymentProvider: 'paypal',
            paypalCaptureId: capture.captureId ?? '',
            paypalOrderId: order.paypalOrderId,
          },
          status: SubscriptionStatus.ACTIVE,
          stripePriceId: stripePriceId ?? undefined,
          tier: 'PRO',
          transactionType: TransactionType.LIFETIME,
          userId: order.userId,
        },
      })
    }

    await tx.payPalOrder.update({
      data: {
        captureId: capture.captureId ?? undefined,
        lastWebhookAt: new Date(),
        metadata: { ...metadata, processedSuccessfully: true },
        payerId: capture.payerId ?? undefined,
        status: capture.status,
      },
      where: { paypalOrderId: order.paypalOrderId },
    })
  })
  await stopRecurringPlans(order.userId)
}
