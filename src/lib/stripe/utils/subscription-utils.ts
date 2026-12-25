import { SubscriptionStatus, TransactionType } from '@prisma/client'
import type { Prisma, Subscription } from '@prisma/client'
import type Stripe from 'stripe'
import { z } from 'zod'

import { cancelSubscription } from '@/lib/paypal'
import { reportError } from '@/lib/report-error'
import { stripe } from '@/lib/stripe-server'

import { billingMetadata, isPresentStripeId, normalizeStripeId } from './billing-facts'

export const isLifetimePrice = async function isLifetimePrice(priceId: string): Promise<boolean> {
  const { getCurrentPeriod } = await import('@/utils/subscription')
  const pricePeriod = getCurrentPeriod(priceId)

  // Add explicit logging to track price period detection
  console.log(`Checking if price ${priceId} is lifetime: detected period=${pricePeriod}`)

  // If we're not 100% sure it's a lifetime price, don't treat it as one
  if (pricePeriod === 'lifetime') {
    return true
  }

  // Extra safety check to prevent false positives
  // Always return false for non-lifetime periods to be safe
  console.log(`Price ${priceId} is not lifetime, detected as ${pricePeriod}`)
  return false
}

export const findExistingCryptoSubscription = async function findExistingCryptoSubscription(
  userId: string,
  customerId: string,
  sessionId: string,
  tx: Prisma.TransactionClient,
) {
  return await tx.subscription.findFirst({
    where: {
      OR: [
        // Check for recurring subscriptions
        {
          metadata: {
            equals: 'true',
            path: ['isCryptoPayment'],
          },
          stripeCustomerId: customerId,
          transactionType: 'RECURRING',
        },
        // Also check for one-time crypto payments with our special ID format
        {
          stripeSubscriptionId: `crypto_${sessionId}`,
        },
      ],
      userId,
    },
  })
}

export const getRenewalInvoiceId = function getRenewalInvoiceId(metadata: Prisma.JsonObject) {
  return z.string().min(1).safeParse(metadata.renewalInvoiceId).data
}

export const cancelInvoiceIfPending = async function cancelInvoiceIfPending(
  invoiceId: string,
  context: string,
): Promise<void> {
  try {
    const invoice = await stripe.invoices.retrieve(invoiceId)
    if (invoice.status === 'draft') {
      await stripe.invoices.del(invoiceId)
      console.log(`Deleted draft invoice ${invoiceId} (${context})`)
    } else if (invoice.status === 'open') {
      await stripe.invoices.voidInvoice(invoiceId)
      console.log(`Voided open invoice ${invoiceId} (${context})`)
    }
  } catch (error) {
    reportError('Failed to cancel invoice', error, { context, invoiceId })
  }
}

// Each cancellation writes through the same transaction. If a write fails, stop before
// issuing further Stripe cancellations that a database rollback cannot undo.
export const cancelSubscriptionsInOrder = async function cancelSubscriptionsInOrder<T>(
  subscriptions: T[],
  cancel: (subscription: T) => Promise<void>,
): Promise<void> {
  const cancelNext = async (index: number): Promise<void> => {
    if (index < subscriptions.length) {
      await cancel(subscriptions[index])
      await cancelNext(index + 1)
    }
  }
  await cancelNext(0)
}

const PAYPAL_PREFIX = 'paypal_'

export const cancelForLifetimeUpgrade = async function cancelForLifetimeUpgrade(
  userId: string,
  tx: Prisma.TransactionClient,
  openNodeInvoiceId?: string,
): Promise<void> {
  const activeSubscriptions = await tx.subscription.findMany({
    where: {
      NOT: { status: SubscriptionStatus.CANCELED },
      transactionType: { not: TransactionType.LIFETIME },
      userId,
    },
  })

  await cancelSubscriptionsInOrder(activeSubscriptions, async (subscription: Subscription) => {
    const { stripeSubscriptionId } = subscription
    if (stripeSubscriptionId?.startsWith(PAYPAL_PREFIX) === true) {
      try {
        await cancelSubscription(
          stripeSubscriptionId.slice(PAYPAL_PREFIX.length),
          'Replaced by lifetime access',
        )
      } catch (error) {
        // PayPal may still be billing, so the plan has to stay on record.
        reportError('Failed to cancel PayPal subscription', error, { stripeSubscriptionId })
        return
      }
    } else if (
      isPresentStripeId(stripeSubscriptionId) &&
      !stripeSubscriptionId.startsWith('crypto_')
    ) {
      try {
        await stripe.subscriptions.cancel(stripeSubscriptionId, {
          invoice_now: false,
          prorate: true,
        })
      } catch (error) {
        reportError('Failed to cancel Stripe subscription', error, { stripeSubscriptionId })
      }
    }

    const metadata = { ...billingMetadata(subscription.metadata) }
    const pendingId = getRenewalInvoiceId(metadata)
    if (pendingId !== undefined) {
      await cancelInvoiceIfPending(
        pendingId,
        `subscription ${subscription.id} during lifetime upgrade`,
      )
      if (openNodeInvoiceId === undefined) {
        delete metadata.renewalInvoiceId
        delete metadata.renewalDueDate
      }
    }

    // Provider-paid invoices keep their original renewal fields for the credit trail.
    if (openNodeInvoiceId !== undefined) {
      metadata.openNodeInvoiceId = openNodeInvoiceId
    }

    await tx.subscription.update({
      data: {
        cancelAtPeriodEnd: true,
        metadata: {
          ...metadata,
          upgradedAt: new Date().toISOString(),
          upgradedToLifetime: 'true',
        },
        status: SubscriptionStatus.CANCELED,
        updatedAt: new Date(),
      },
      where: { id: subscription.id },
    })
  })
}

export const createLifetimePurchase = async function createLifetimePurchase(
  userId: string,
  customerId: string | null,
  priceId: string | null,
  tx: Prisma.TransactionClient,
  metadata?: Prisma.InputJsonObject,
): Promise<{ id: string }> {
  const existingLifetimePurchase = await tx.subscription.findFirst({
    select: {
      id: true,
    },
    where: {
      status: SubscriptionStatus.ACTIVE,
      transactionType: TransactionType.LIFETIME,
      userId,
    },
  })

  if (existingLifetimePurchase) {
    console.log(
      `Skipping duplicate lifetime purchase for user ${userId}; active lifetime subscription ${existingLifetimePurchase.id} already exists`,
    )
    return existingLifetimePurchase
  }

  // Lifetime subscriptions don't expire for 100 years
  const farFutureDate = new Date()
  farFutureDate.setFullYear(farFutureDate.getFullYear() + 100)

  console.log(
    `Creating lifetime purchase for user ${userId} with price ID ${priceId} in createLifetimePurchase`,
  )

  return await tx.subscription.create({
    data: {
      cancelAtPeriodEnd: false,
      currentPeriodEnd: farFutureDate,
      metadata,
      status: SubscriptionStatus.ACTIVE,
      stripeCustomerId: customerId,
      stripePriceId: priceId ?? undefined,
      tier: 'PRO',
      transactionType: TransactionType.LIFETIME,
      userId,
    },
    select: {
      id: true,
    },
  })
}

export const getRenewalAmount = async function getRenewalAmount(priceId: string): Promise<number> {
  const { unit_amount: amount } = await stripe.prices.retrieve(priceId)
  if (amount === null || !Number.isFinite(amount) || amount <= 0) {
    throw new Error('Price unit amount is not set')
  }
  return amount
}

export const createCryptoSubscription = async function createCryptoSubscription(
  userId: string,
  session: Pick<Stripe.Checkout.Session, 'id'> &
    Partial<Pick<Stripe.Checkout.Session, 'payment_intent'>>,
  priceId: string,
  customerId: string,
  tx: Prisma.TransactionClient,
  startFromDate?: Date,
): Promise<boolean> {
  // Import the crypto price period determination function
  const { getCurrentPeriod } = await import('@/utils/subscription')
  const pricePeriod = getCurrentPeriod(priceId)

  console.log(`Creating crypto subscription for price ${priceId} with period ${pricePeriod}`)

  if (pricePeriod === 'lifetime') {
    console.log(`Detected lifetime crypto payment for price ${priceId}`)
    await createLifetimePurchase(userId, customerId, priceId, tx)
    return true
  }

  const intentId = normalizeStripeId(session.payment_intent)
  const paymentIntentId = isPresentStripeId(intentId) ? intentId : undefined
  const isAnnual = pricePeriod === 'annual'
  // Use startFromDate if provided (for upgrades) or current date for new subscriptions
  const startDate = startFromDate ?? new Date()
  const periodEnd = new Date(startDate)

  if (isAnnual) {
    periodEnd.setFullYear(periodEnd.getFullYear() + 1)
  } else {
    // Monthly
    periodEnd.setMonth(periodEnd.getMonth() + 1)
  }

  if (startFromDate) {
    console.log(
      `Upgrade detected: Creating new ${pricePeriod} subscription starting from ${startFromDate.toISOString()}, ending on ${periodEnd.toISOString()}`,
    )
  }

  // Create a draft invoice for future payment (to be sent at the end of the period)
  // We're creating this upfront so we can reference it in our DB record
  const renewalDate = new Date(periodEnd)
  // Set the invoice date to 7 days before the period ends
  renewalDate.setDate(renewalDate.getDate() - 7)

  try {
    // For crypto payments, we create a draft invoice instead of a subscription
    // Since crypto payments are one-time and not recurring
    const invoice = await stripe.invoices.create({
      // Enable automatic advancement so Stripe handles finalization
      auto_advance: true,
      automatically_finalizes_at: Math.floor(renewalDate.getTime() / 1000),
      collection_method: 'send_invoice',
      customer: customerId,
      description: `Crypto Dotabod Pro ${pricePeriod.charAt(0).toUpperCase() + pricePeriod.slice(1)} subscription`,
      // Due date 7 days after finalization date
      due_date: Math.floor((renewalDate.getTime() + 7 * 24 * 60 * 60 * 1000) / 1000),
      metadata: {
        isCryptoPayment: 'true',
        isRenewalInvoice: 'true',
        originalCheckoutSession: session.id,
        pricePeriod,
        userId,
      },
    })

    // Add the line item for the price
    await stripe.invoiceItems.create({
      amount: await getRenewalAmount(priceId),
      customer: customerId,
      description: `Crypto Dotabod Pro ${pricePeriod.charAt(0).toUpperCase() + pricePeriod.slice(1)} subscription`,
      invoice: invoice.id,
    })

    console.log(
      `Created renewal draft invoice ${invoice.id} for crypto payment to be sent on ${renewalDate.toISOString()}`,
    )

    // Store the invoice ID for reference
    const renewalInvoiceId = invoice.id

    // Create a subscription record with auto-expiry at period end
    await tx.subscription.create({
      data: {
        // Will expire at the end of the period
        cancelAtPeriodEnd: true,
        currentPeriodEnd: periodEnd,
        metadata: {
          checkoutSessionId: session.id,
          isCryptoPayment: 'true',
          paymentIntentId,
          priceType: pricePeriod,
          renewalDueDate: renewalDate.toISOString(),
          // Store reference to the draft invoice,
          renewalInvoiceId,
        },
        status: SubscriptionStatus.ACTIVE,
        stripeCustomerId: customerId,
        stripePriceId: priceId,
        // Use a prefix to identify crypto payments
        stripeSubscriptionId: `crypto_${session.id}`,
        tier: 'PRO',
        transactionType: TransactionType.RECURRING,
        userId,
      },
    })

    console.log(
      `Created crypto subscription (${pricePeriod}) ending on ${periodEnd.toISOString()} with renewal invoice to be sent ${renewalDate.toISOString()}`,
    )
    return true
  } catch (error) {
    reportError('Failed to set up crypto payment renewal', error)

    // Still create the subscription but without renewal info
    await tx.subscription.create({
      data: {
        cancelAtPeriodEnd: true,
        currentPeriodEnd: periodEnd,
        metadata: {
          checkoutSessionId: session.id,
          isCryptoPayment: 'true',
          paymentIntentId,
          priceType: pricePeriod,
          renewalError: 'true',
        },
        status: SubscriptionStatus.ACTIVE,
        stripeCustomerId: customerId,
        stripePriceId: priceId,
        stripeSubscriptionId: `crypto_${session.id}`,
        tier: 'PRO',
        transactionType: TransactionType.RECURRING,
        userId,
      },
    })

    console.log(
      `Created crypto subscription (${pricePeriod}) ending on ${periodEnd.toISOString()} (without renewal due to error)`,
    )
    return true
  }
}
