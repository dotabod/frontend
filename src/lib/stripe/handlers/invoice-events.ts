import { Prisma, SubscriptionStatus, TransactionType } from '@prisma/client'
import type { Subscription } from '@prisma/client'
import type Stripe from 'stripe'
import { z } from 'zod'

import { reportError } from '@/lib/report-error'
import { stripe } from '@/lib/stripe-server'
import { hasCryptoInvoiceBeenCredited } from '@/lib/stripe/utils/crypto-invoice-credit'
import { getCurrentPeriod } from '@/utils/subscription'

import { billingMetadata, isPresentStripeId, normalizeStripeId } from '../utils/billing-facts'
import { withErrorHandling } from '../utils/error-handling'
import {
  cancelForLifetimeUpgrade,
  createCryptoSubscription,
  createLifetimePurchase,
  getRenewalAmount,
  isLifetimePrice,
} from '../utils/subscription-utils'

const getInvoiceSubscriptionId = function getInvoiceSubscriptionId(
  invoice: Stripe.Invoice,
): string | null {
  const firstLine = invoice.lines.data.at(0)
  const subscriptionId = normalizeStripeId(firstLine?.subscription)
  if (isPresentStripeId(subscriptionId)) {
    return subscriptionId
  }
  const parent = firstLine?.parent
  return parent?.type === 'subscription_item_details'
    ? (parent.subscription_item_details?.subscription ?? null)
    : null
}

const mapStripeStatus = function mapStripeStatus(status: string): SubscriptionStatus {
  switch (status) {
    case 'active': {
      return SubscriptionStatus.ACTIVE
    }
    case 'trialing': {
      return SubscriptionStatus.TRIALING
    }
    case 'past_due': {
      return SubscriptionStatus.PAST_DUE
    }
    case 'canceled': {
      return SubscriptionStatus.CANCELED
    }
    case 'unpaid': {
      return SubscriptionStatus.PAST_DUE
    }
    case 'incomplete': {
      return SubscriptionStatus.PAST_DUE
    }
    case 'incomplete_expired': {
      return SubscriptionStatus.CANCELED
    }
    default: {
      return SubscriptionStatus.CANCELED
    }
  }
}

type CryptoUserResolutionSource =
  | 'invoice_metadata'
  | 'customer_metadata'
  | 'opennode_charge'
  | 'subscription_lookup'

const resolveUserIdForCryptoInvoice = async function resolveUserIdForCryptoInvoice(
  invoice: Stripe.Invoice,
  tx: Prisma.TransactionClient,
): Promise<{ userId: string; source: CryptoUserResolutionSource } | null> {
  if (isPresentStripeId(invoice.metadata?.userId)) {
    return { source: 'invoice_metadata', userId: invoice.metadata.userId }
  }

  const customerId = normalizeStripeId(invoice.customer)

  if (!isPresentStripeId(customerId)) {
    return null
  }

  try {
    const customer = await stripe.customers.retrieve(customerId)
    if (!customer.deleted && customer.metadata?.userId) {
      return { source: 'customer_metadata', userId: customer.metadata.userId }
    }
  } catch (error) {
    reportError('Failed to find the user for a customer', error, { customerId })
  }

  const openNodeCharge = await tx.openNodeCharge.findUnique({
    select: { userId: true },
    where: { stripeInvoiceId: invoice.id },
  })

  if (isPresentStripeId(openNodeCharge?.userId)) {
    return { source: 'opennode_charge', userId: openNodeCharge.userId }
  }

  const existingSubscription = await tx.subscription.findFirst({
    orderBy: { updatedAt: 'desc' },
    select: { userId: true },
    where: {
      NOT: { status: SubscriptionStatus.CANCELED },
      stripeCustomerId: customerId,
    },
  })

  if (isPresentStripeId(existingSubscription?.userId)) {
    return { source: 'subscription_lookup', userId: existingSubscription.userId }
  }

  return null
}

interface CryptoInvoice {
  invoice: Stripe.Invoice
  tx: Prisma.TransactionClient
  customerId: string
  userId: string
}

const nextPeriodEnd = function nextPeriodEnd(start: Date, period: string): Date {
  const end = new Date(start)
  if (period === 'annual') {
    end.setFullYear(end.getFullYear() + 1)
  } else {
    end.setMonth(end.getMonth() + 1)
  }
  return end
}

// A late payment starts today. An early one keeps the remaining paid time.
const nextPeriodStart = function nextPeriodStart(previousEnd: Date | null): Date {
  return new Date(Math.max(previousEnd?.getTime() ?? 0, Date.now()))
}

const isOverdue = function isOverdue(invoice: Stripe.Invoice): boolean {
  return (
    invoice.status === 'open' &&
    invoice.due_date !== null &&
    invoice.due_date !== 0 &&
    invoice.due_date * 1000 < Date.now()
  )
}

const isClosedUnpaid = function isClosedUnpaid(invoice: Stripe.Invoice): boolean {
  return invoice.status === 'uncollectible' || invoice.status === 'void'
}

const handleUnmatchedInvoice = async function handleUnmatchedInvoice({
  invoice,
  tx,
  customerId,
  userId,
}: CryptoInvoice): Promise<boolean> {
  // A paid invoice that credited nothing must trigger a retry. An abandoned checkout
  // only needs a status update if an active subscription belongs to this customer.
  if (!isClosedUnpaid(invoice) && !isOverdue(invoice)) {
    return invoice.status !== 'paid'
  }
  const active = await tx.subscription.findFirst({
    where: {
      status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.PAST_DUE] },
      stripeCustomerId: customerId,
      userId,
    },
  })
  if (active) {
    await tx.subscription.update({
      data: {
        metadata: {
          ...billingMetadata(active.metadata),
          lastInvoiceStatus: invoice.status,
          lastUnpaidInvoiceId: invoice.id,
        },
        status: isClosedUnpaid(invoice) ? SubscriptionStatus.CANCELED : SubscriptionStatus.PAST_DUE,
        updatedAt: new Date(),
      },
      where: { id: active.id },
    })
  }
  return true
}

const creditRenewalInvoice = async function creditRenewalInvoice(
  { invoice, tx, userId, customerId }: CryptoInvoice,
  subscription: Subscription,
): Promise<boolean> {
  if (subscription.transactionType === TransactionType.LIFETIME) {
    return true
  }

  const priceId = subscription.stripePriceId
  if (!isPresentStripeId(priceId)) {
    reportError('Subscription has no price ID', null, { subscriptionId: subscription.id })
    return false
  }
  const metadata = billingMetadata(subscription.metadata)
  const pricePeriod = z.string().min(1).safeParse(metadata.priceType).data ?? 'monthly'

  const newPeriodEnd = nextPeriodEnd(nextPeriodStart(subscription.currentPeriodEnd), pricePeriod)
  const renewalDate = new Date(newPeriodEnd)
  renewalDate.setDate(renewalDate.getDate() - 7)

  try {
    // Create a new draft invoice for the next period
    const params: Stripe.InvoiceCreateParams = {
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
        previousInvoiceId: invoice.id ?? '',
        pricePeriod,
        userId,
      },
    }

    const newInvoice = await stripe.invoices.create(params)

    // Add the line item for the price
    await stripe.invoiceItems.create({
      amount: await getRenewalAmount(priceId),
      customer: customerId,
      description: `Crypto Dotabod Pro ${pricePeriod.charAt(0).toUpperCase() + pricePeriod.slice(1)} subscription`,
      invoice: newInvoice.id,
    })

    console.log(`Created new renewal draft invoice ${newInvoice.id} for next crypto payment period`)

    // Update the subscription with the new period end and invoice ID
    await tx.subscription.update({
      data: {
        // Will expire at the end of the period
        cancelAtPeriodEnd: true,
        currentPeriodEnd: newPeriodEnd,
        metadata: {
          ...metadata,
          previousRenewalInvoiceId: invoice.id ?? '',
          priceType: pricePeriod,
          renewalDueDate: renewalDate.toISOString(),
          renewalInvoiceId: newInvoice.id,
        },
        status: SubscriptionStatus.ACTIVE,
        updatedAt: new Date(),
      },
      where: { id: subscription.id },
    })

    console.log(
      `Updated crypto subscription ${subscription.id} with new period end ${newPeriodEnd.toISOString()} and new invoice ID ${newInvoice.id}`,
    )

    return true
  } catch (error) {
    reportError('Failed to create next crypto renewal invoice', error)

    // Still update the subscription period
    await tx.subscription.update({
      data: {
        cancelAtPeriodEnd: true,
        currentPeriodEnd: newPeriodEnd,
        metadata: {
          ...metadata,
          previousRenewalInvoiceId: invoice.id,
          renewalError: 'true',
        },
        status: SubscriptionStatus.ACTIVE,
        updatedAt: new Date(),
      },
      where: { id: subscription.id },
    })

    // The payment is credited. The renewalError flag identifies a missing next invoice.
    return true
  }
}

const applyCryptoInvoice = async function applyCryptoInvoice(
  context: CryptoInvoice,
): Promise<boolean> {
  const { invoice, tx, customerId } = context
  const subscription = await tx.subscription.findFirst({
    where: {
      metadata: { equals: invoice.id, path: ['renewalInvoiceId'] },
      stripeCustomerId: customerId,
    },
  })

  if (!subscription) {
    return await handleUnmatchedInvoice(context)
  }
  if (invoice.status === 'paid') {
    return await creditRenewalInvoice(context, subscription)
  }
  if (isClosedUnpaid(invoice)) {
    await tx.subscription.update({
      data: {
        metadata: {
          ...billingMetadata(subscription.metadata),
          cancellationReason: 'invoice_uncollectible',
          lastUnpaidInvoiceId: invoice.id,
        },
        status: SubscriptionStatus.CANCELED,
        updatedAt: new Date(),
      },
      where: { id: subscription.id },
    })
  } else if (isOverdue(invoice)) {
    await tx.subscription.update({
      data: {
        metadata: {
          ...billingMetadata(subscription.metadata),
          lastOverdueInvoiceId: invoice.id,
        },
        status: SubscriptionStatus.PAST_DUE,
        updatedAt: new Date(),
      },
      where: { id: subscription.id },
    })
  }

  return true
}

const applyLifetimeInvoice = async function applyLifetimeInvoice(
  { invoice, tx, userId, customerId }: CryptoInvoice,
  priceId: string,
): Promise<boolean> {
  const existing = await tx.subscription.findFirst({
    select: { id: true },
    where: {
      status: SubscriptionStatus.ACTIVE,
      transactionType: TransactionType.LIFETIME,
      userId,
    },
  })
  if (existing) {
    console.log(`Skipping duplicate lifetime purchase for invoice ${invoice.id}`)
    return true
  }

  const openNodeInvoiceId = invoice.id ?? ''
  await cancelForLifetimeUpgrade(userId, tx, openNodeInvoiceId)
  await createLifetimePurchase(userId, customerId, priceId, tx, {
    isCryptoPayment: 'true',
    openNodeInvoiceId,
    paymentProvider: 'opennode',
  })
  return true
}

const handleCryptoRenewal = async function handleCryptoRenewal(
  invoice: Stripe.Invoice,
  subscription: Subscription,
  tx: Prisma.TransactionClient,
  pricePeriod: string,
): Promise<boolean> {
  const newPeriodEnd = nextPeriodEnd(nextPeriodStart(subscription.currentPeriodEnd), pricePeriod)

  // Update subscription with new period end
  await tx.subscription.update({
    data: {
      cancelAtPeriodEnd: true,
      currentPeriodEnd: newPeriodEnd,
      metadata: {
        ...billingMetadata(subscription.metadata),
        lastRenewalInvoiceId: invoice.id ?? '',
        renewedAt: new Date().toISOString(),
      },
      status: SubscriptionStatus.ACTIVE,
      updatedAt: new Date(),
    },
    where: { id: subscription.id },
  })

  return true
}

const getInvoicePriceId = function getInvoicePriceId(invoice: Stripe.Invoice): string | null {
  const priceId = invoice.metadata?.stripePriceId
  if (isPresentStripeId(priceId)) {
    return priceId
  }
  const line = invoice.lines?.data?.at(0)
  return line?.parent ? normalizeStripeId(line.pricing?.price_details?.price) : null
}

const applyProviderPayment = async function applyProviderPayment(
  context: CryptoInvoice,
): Promise<boolean> {
  const { invoice, tx, customerId, userId } = context
  const priceId = getInvoicePriceId(invoice)
  if (!isPresentStripeId(priceId)) {
    reportError('Paid crypto invoice has no price ID', null, { invoiceId: invoice.id })
    return false
  }

  if (await isLifetimePrice(priceId)) {
    return await applyLifetimeInvoice(context, priceId)
  }
  const existing = await tx.subscription.findFirst({
    where: {
      NOT: { status: SubscriptionStatus.CANCELED },
      metadata: { equals: 'true', path: ['isCryptoPayment'] },
      stripeCustomerId: customerId,
      userId,
    },
  })

  // Both providers use this identifier for the original purchase and the credit check.
  const session = { id: `opennode_${invoice.id}` }
  if (!existing) {
    return await createCryptoSubscription(userId, session, priceId, customerId, tx)
  }

  const period = getCurrentPeriod(priceId)
  const existingPeriod = isPresentStripeId(existing.stripePriceId)
    ? getCurrentPeriod(existing.stripePriceId)
    : 'unknown'
  if (existingPeriod === period) {
    return await handleCryptoRenewal(invoice, existing, tx, period)
  }

  await tx.subscription.update({
    data: {
      cancelAtPeriodEnd: true,
      metadata: {
        ...billingMetadata(existing.metadata),
        openNodeInvoiceId: invoice.id ?? '',
        upgradedAt: new Date().toISOString(),
        upgradedTo: period,
      },
      status: SubscriptionStatus.CANCELED,
      updatedAt: new Date(),
    },
    where: { id: existing.id },
  })

  return await createCryptoSubscription(
    userId,
    session,
    priceId,
    customerId,
    tx,
    nextPeriodStart(existing.currentPeriodEnd),
  )
}

const handleCryptoInvoiceEvent = async function handleCryptoInvoiceEvent(
  invoice: Stripe.Invoice,
  tx: Prisma.TransactionClient,
): Promise<boolean> {
  const customerId = normalizeStripeId(invoice.customer)
  if (!isPresentStripeId(customerId)) {
    reportError('Paid crypto invoice has no customer', null, { invoiceId: invoice.id })
    return false
  }
  const resolvedUser = await resolveUserIdForCryptoInvoice(invoice, tx)
  if (!resolvedUser || resolvedUser.userId === '') {
    reportError('Paid crypto invoice has no user', null, { invoiceId: invoice.id })
    return false
  }

  const { userId, source } = resolvedUser
  const provider = invoice.metadata?.paymentProvider
  const providerPaid =
    invoice.status === 'paid' && (provider === 'opennode' || provider === 'nowpayments')
  console.log(
    JSON.stringify({
      customerId,
      event: providerPaid ? 'opennode_user_resolution' : 'crypto_user_resolution',
      invoiceId: invoice.id,
      source,
      userId,
    }),
  )

  const apply = providerPaid ? applyProviderPayment : applyCryptoInvoice
  const context = providerPaid ? 'handleOpenNodeInvoicePaid' : 'handleCryptoInvoiceEvent'
  return (
    (await withErrorHandling(
      async () => await apply({ customerId, invoice, tx, userId }),
      `${context}(${invoice.id})`,
      providerPaid ? userId : customerId,
    )) === true
  )
}

export const handleInvoiceEvent = async function handleInvoiceEvent(
  invoice: Stripe.Invoice,
  tx: Prisma.TransactionClient,
): Promise<boolean> {
  if (isPresentStripeId(invoice.id)) {
    await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${invoice.id}))`)
  }

  // The lock lets concurrent NOWPayments and Stripe notifications see the first credit.
  if (
    invoice.status === 'paid' &&
    invoice.metadata?.isCryptoPayment === 'true' &&
    invoice.id !== undefined &&
    (await hasCryptoInvoiceBeenCredited(tx, invoice.id))
  ) {
    console.log(`Skipping crypto invoice ${invoice.id}: it has already been credited`)
    return true
  }

  if (invoice.metadata?.isCryptoPayment === 'true') {
    return await handleCryptoInvoiceEvent(invoice, tx)
  }

  const subscriptionId = getInvoiceSubscriptionId(invoice)

  // Regular subscription invoices
  if (!isPresentStripeId(subscriptionId)) {
    console.log(
      `Skipping invoice event ${invoice.id}: no subscription on first line item (status: ${invoice.status})`,
    )
    return true
  }

  return (
    (await withErrorHandling(
      async () => {
        const subscription = await stripe.subscriptions.retrieve(subscriptionId)
        // Map Stripe status to our internal status
        const status = mapStripeStatus(subscription.status)
        const currentPeriodEnd = new Date(subscription.items.data[0]?.current_period_end * 1000)

        // Update the subscription record with the latest status
        await tx.subscription.updateMany({
          data: {
            cancelAtPeriodEnd: subscription.cancel_at_period_end,
            currentPeriodEnd,
            status,
            updatedAt: new Date(),
          },
          where: { stripeSubscriptionId: subscription.id },
        })

        return true
      },
      `handleInvoiceEvent(${invoice.id})`,
      normalizeStripeId(invoice.customer) ?? undefined,
    )) === true
  )
}
