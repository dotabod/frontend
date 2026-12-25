import type { Prisma } from '@prisma/client'
import { SubscriptionStatus } from '@prisma/client'
import type Stripe from 'stripe'

import { reportError } from '@/lib/report-error'
import { stripe } from '@/lib/stripe-server'
import { getCurrentPeriod } from '@/utils/subscription'
import type { PricePeriod } from '@/utils/subscription'

import { GiftService } from '../services/gift-service'
import { billingMetadata, isPresentStripeId, normalizeStripeId } from '../utils/billing-facts'
import { withErrorHandling } from '../utils/error-handling'
import { cancelReplacedSubscription } from '../utils/replaced-subscription'
import {
  cancelForLifetimeUpgrade,
  cancelInvoiceIfPending,
  cancelSubscriptionsInOrder,
  createCryptoSubscription,
  createLifetimePurchase,
  findExistingCryptoSubscription,
  getRenewalInvoiceId,
  isLifetimePrice,
} from '../utils/subscription-utils'
import { handleSubscriptionEvent } from './subscription-events'

// The old subscription is only canceled once the new one is recorded, so a failed sync never
// Leaves the user without a subscription on file.
const recordCheckoutSubscription = async function recordCheckoutSubscription(
  subscription: Stripe.Subscription,
  session: Stripe.Checkout.Session,
  tx: Prisma.TransactionClient,
): Promise<boolean> {
  const recorded = await handleSubscriptionEvent(subscription, tx)
  if (recorded) {
    await cancelReplacedSubscription(
      stripe.subscriptions,
      session.metadata?.previousSubscriptionId,
      subscription.id,
    )
  }
  return recorded
}

interface PaymentCheckout {
  customerId: string
  priceId: string
  session: Stripe.Checkout.Session
  tx: Prisma.TransactionClient
  userId: string
}

const cancelPreviousPlan = async function cancelPreviousPlan(
  previousSubscriptionId: string,
  tx: Prisma.TransactionClient,
): Promise<void> {
  try {
    await stripe.subscriptions.cancel(previousSubscriptionId, { invoice_now: false, prorate: true })
    const previous = await tx.subscription.findFirst({
      where: { stripeSubscriptionId: previousSubscriptionId },
    })
    const pendingId = getRenewalInvoiceId(billingMetadata(previous?.metadata))
    if (pendingId !== undefined) {
      await cancelInvoiceIfPending(pendingId, 'previous subscription during lifetime upgrade')
    }
  } catch (error) {
    reportError('Failed to cancel previous subscription', error)
  }
}

const cancelMatchingRegularPlans = async function cancelMatchingRegularPlans(
  userId: string,
  cryptoPeriod: PricePeriod,
  tx: Prisma.TransactionClient,
): Promise<void> {
  const subscriptions = await tx.subscription.findMany({
    select: { id: true, metadata: true, stripePriceId: true, stripeSubscriptionId: true },
    where: {
      NOT: { status: SubscriptionStatus.CANCELED },
      stripeSubscriptionId: { not: null },
      userId,
    },
  })

  await cancelSubscriptionsInOrder(subscriptions, async (subscription) => {
    const { stripeSubscriptionId, stripePriceId } = subscription
    const metadata = billingMetadata(subscription.metadata)
    if (metadata.isCryptoPayment === 'true' || !isPresentStripeId(stripeSubscriptionId)) {
      return
    }

    const regularPeriod = isPresentStripeId(stripePriceId)
      ? getCurrentPeriod(stripePriceId)
      : 'unknown'
    if (cryptoPeriod !== 'lifetime' && regularPeriod !== cryptoPeriod) {
      return
    }

    try {
      await stripe.subscriptions.cancel(stripeSubscriptionId, { invoice_now: false, prorate: true })
      await tx.subscription.update({
        data: {
          cancelAtPeriodEnd: true,
          metadata: {
            ...metadata,
            newCryptoPeriod: cryptoPeriod,
            previousPriceId: stripePriceId,
            switchedAt: new Date().toISOString(),
            switchedToCrypto: 'true',
          },
          status: SubscriptionStatus.CANCELED,
          updatedAt: new Date(),
        },
        where: { id: subscription.id },
      })
    } catch (error) {
      reportError('Error canceling regular subscription', error, { stripeSubscriptionId })
    }
  })
}

const completeLifetimeCheckout = async function completeLifetimeCheckout({
  userId,
  customerId,
  priceId,
  session,
  tx,
}: PaymentCheckout): Promise<boolean> {
  await cancelForLifetimeUpgrade(userId, tx)
  await createLifetimePurchase(userId, customerId, priceId, tx, { checkoutSessionId: session.id })
  return true
}

const isRecurringPeriod = function isRecurringPeriod(period: PricePeriod): boolean {
  return period === 'monthly' || period === 'annual'
}

const completeCryptoCheckout = async function completeCryptoCheckout(
  checkout: PaymentCheckout,
): Promise<boolean> {
  const { userId, customerId, priceId, session, tx } = checkout
  const existing = await findExistingCryptoSubscription(userId, customerId, session.id, tx)
  const metadata = { ...billingMetadata(existing?.metadata) }
  const pendingId = getRenewalInvoiceId(metadata)
  if (existing && pendingId !== undefined) {
    await cancelInvoiceIfPending(
      pendingId,
      `existing crypto subscription ${existing.id} after checkout ${session.id}`,
    )
  }

  const period = getCurrentPeriod(priceId)
  await cancelMatchingRegularPlans(userId, period, tx)

  if (await isLifetimePrice(priceId)) {
    return await completeLifetimeCheckout(checkout)
  }
  if (!existing) {
    return await createCryptoSubscription(userId, session, priceId, customerId, tx)
  }

  // A repeated checkout must not grant another period. Only replace a monthly/annual plan
  // when the purchase changes its interval.
  const previousPriceId = existing.stripePriceId
  if (!isPresentStripeId(previousPriceId) || previousPriceId === priceId) {
    return true
  }
  const previousPeriod = getCurrentPeriod(previousPriceId)
  if (
    previousPeriod === period ||
    !isRecurringPeriod(previousPeriod) ||
    !isRecurringPeriod(period)
  ) {
    return true
  }

  delete metadata.renewalInvoiceId
  delete metadata.renewalDueDate
  if (pendingId !== undefined) {
    metadata.previousRenewalInvoiceId = pendingId
    metadata.previousRenewalInvoiceCanceledAt = new Date().toISOString()
  }
  await tx.subscription.update({
    data: {
      cancelAtPeriodEnd: true,
      metadata: {
        ...metadata,
        previousPriceId,
        upgradedAt: new Date().toISOString(),
        upgradedTo: period,
      },
      status: SubscriptionStatus.CANCELED,
      updatedAt: new Date(),
    },
    where: { id: existing.id },
  })

  // Preserve the remaining paid time when changing plans.
  return await createCryptoSubscription(
    userId,
    session,
    priceId,
    customerId,
    tx,
    existing.currentPeriodEnd ?? new Date(),
  )
}

const completePaymentCheckout = async function completePaymentCheckout(
  session: Stripe.Checkout.Session,
  userId: string,
  tx: Prisma.TransactionClient,
): Promise<boolean> {
  const lineItems = await stripe.checkout.sessions.listLineItems(session.id)
  const priceId = lineItems.data[0]?.price?.id
  const customerId = normalizeStripeId(session.customer)
  if (!isPresentStripeId(customerId)) {
    throw new Error(`Missing customer for checkout ${session.id}`)
  }

  if (
    session.metadata?.isUpgradeToLifetime === 'true' &&
    isPresentStripeId(session.metadata.previousSubscriptionId) &&
    // PayPal plans are canceled at PayPal once the lifetime purchase is recorded.
    !session.metadata.previousSubscriptionId.startsWith('paypal_')
  ) {
    await cancelPreviousPlan(session.metadata.previousSubscriptionId, tx)
  }

  if (!isPresentStripeId(priceId)) {
    reportError('Paid checkout has no price ID', null, { sessionId: session.id })
    return true
  }
  const checkout = { customerId, priceId, session, tx, userId }
  if (session.metadata?.isCryptoPayment === 'true' && session.payment_status === 'paid') {
    return await completeCryptoCheckout(checkout)
  }
  if (await isLifetimePrice(priceId)) {
    return await completeLifetimeCheckout(checkout)
  }
  return true
}

export const handleCheckoutCompleted = async function handleCheckoutCompleted(
  session: Stripe.Checkout.Session,
  tx: Prisma.TransactionClient,
): Promise<boolean> {
  if (session.metadata?.isGift === 'true') {
    return await new GiftService(tx).processGiftCheckout(session)
  }

  const userId = session.metadata?.userId
  if (userId === undefined || userId === '') {
    return false
  }

  const result = await withErrorHandling(
    async () => {
      const subscriptionId = normalizeStripeId(session.subscription)
      if (session.mode === 'subscription' && isPresentStripeId(subscriptionId)) {
        const subscription = await stripe.subscriptions.retrieve(subscriptionId)
        return await recordCheckoutSubscription(subscription, session, tx)
      }
      if (session.mode === 'payment') {
        return await completePaymentCheckout(session, userId, tx)
      }
      return false
    },
    `handleCheckoutCompleted(${session.id})`,
    userId,
  )
  return result !== null
}
