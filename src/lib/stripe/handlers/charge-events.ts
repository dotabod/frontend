import { Prisma, SubscriptionStatus } from '@prisma/client'
import type Stripe from 'stripe'

import { reportError } from '@/lib/report-error'
import { stripe } from '@/lib/stripe-server'

import type { RefundDependencies, RefundedCharge } from '../services/refund-service'
import { applyChargeRefund } from '../services/refund-service'
import {
  billingMetadata,
  findInvoiceSubscriptionId,
  isPresentStripeId,
  normalizeStripeId,
} from '../utils/billing-facts'
import { withErrorHandling } from '../utils/error-handling'
import {
  createLifetimePurchase,
  findExistingCryptoSubscription,
  isLifetimePrice,
} from '../utils/subscription-utils'

const isLifetimeProduct = function isLifetimeProduct(
  description: string | null | undefined,
  metadata: Stripe.Checkout.Session['metadata'],
): boolean {
  const product = description?.toLowerCase() ?? ''
  return (
    product.includes('lifetime') ||
    product.includes('forever') ||
    metadata?.productType === 'lifetime'
  )
}

const recordLifetimeCharge = async function recordLifetimeCharge(
  charge: Stripe.Charge,
  userId: string,
  tx: Prisma.TransactionClient,
): Promise<void> {
  const paymentIntentId = normalizeStripeId(charge.payment_intent)
  if (!isPresentStripeId(paymentIntentId)) {
    reportError('Lifetime purchase has no payment intent', null, { chargeId: charge.id })
    return
  }

  const sessions = await stripe.checkout.sessions.list({
    limit: 1,
    payment_intent: paymentIntentId,
  })
  const session = sessions.data.at(0)
  if (!session) {
    reportError('Lifetime purchase has no checkout session', null, { chargeId: charge.id })
    return
  }

  const isCryptoPayment =
    charge.payment_method_details?.type === 'crypto' && session.metadata?.isCryptoPayment === 'true'
  const customerId = normalizeStripeId(charge.customer)
  if (isCryptoPayment) {
    if (!isPresentStripeId(customerId)) {
      throw new Error(`Missing Stripe customer for crypto charge ${charge.id}`)
    }
    const existing = await findExistingCryptoSubscription(userId, customerId, session.id, tx)
    if (existing) {
      console.log(`Skipping duplicate crypto charge ${charge.id} for subscription ${existing.id}`)
      return
    }
  }

  const lineItems = await stripe.checkout.sessions.listLineItems(session.id)
  const line = lineItems.data.at(0)
  const priceId = line?.price?.id
  if (!isPresentStripeId(priceId) || !(await isLifetimePrice(priceId))) {
    console.log(
      `Skipping lifetime purchase without a verified lifetime price for charge ${charge.id}`,
    )
    return
  }

  // Crypto charges also require a matching product description or explicit product type.
  if (isCryptoPayment && !isLifetimeProduct(line?.description, session.metadata)) {
    console.warn(`Skipping crypto lifetime purchase with unmatched product for charge ${charge.id}`)
    return
  }

  await createLifetimePurchase(userId, customerId, priceId, tx, {
    chargeId: charge.id,
    checkoutSessionId: session.id,
  })
}

export const handleChargeSucceeded = async function handleChargeSucceeded(
  charge: Stripe.Charge,
  tx: Prisma.TransactionClient,
): Promise<boolean> {
  // Gift credits are handled by GiftService.processGiftCheckout.
  if (charge.metadata?.isGift === 'true') {
    return true
  }

  const userId = charge.metadata?.userId
  if (!userId) {
    console.log(`Skipping charge.succeeded ${charge.id}: missing userId metadata`)
    return true
  }

  return (
    (await withErrorHandling(
      async () => {
        await recordLifetimeCharge(charge, userId, tx)
      },
      `handleChargeSucceeded(${charge.id})`,
      userId,
    )) !== null
  )
}

const isGiftPayment = async function isGiftPayment(paymentIntentId: string): Promise<boolean> {
  try {
    const sessions = await stripe.checkout.sessions.list({
      limit: 1,
      payment_intent: paymentIntentId,
    })

    if (sessions.data.length === 0) {
      return false
    }

    return sessions.data[0].metadata?.isGift === 'true'
  } catch (error) {
    reportError('Error checking if a payment is a gift', error, { paymentIntentId })
    return false
  }
}

// Stripe reports the running total of a charge's refunds, so earlier reversals must be subtracted.
const reversedSoFar = async function reversedSoFar(
  customerId: string,
  key: 'checkoutSessionId' | 'originalTransactionId',
  id: string,
): Promise<number> {
  let total = 0
  for await (const { amount, metadata } of stripe.customers.listBalanceTransactions(customerId, {
    limit: 100,
  })) {
    if (metadata?.isRefund === 'true' && metadata[key] === id) {
      total += amount
    }
  }
  return total
}

const reverseGiftCredit = async function reverseGiftCredit(
  charge: Stripe.Charge,
  giftTransaction: Prisma.GiftTransactionGetPayload<{ include: { giftSubscription: true } }>,
  customerId: string,
  tx: Prisma.TransactionClient,
): Promise<void> {
  console.log(`Found gift transaction record ${giftTransaction.id} for refund`)

  // Calculate the refund amount as a positive number for the reversal
  // If it's a partial refund, calculate the proportion of the credit to reverse
  const originalAmount = giftTransaction.amount
  const refundProportion = charge.amount_refunded / charge.amount
  const refundAmount = Math.round(originalAmount * refundProportion)

  console.log(
    `Calculated refund amount: ${refundAmount} (${refundProportion * 100}% of ${originalAmount})`,
  )

  const reversed = await reversedSoFar(customerId, 'originalTransactionId', giftTransaction.id)
  if (refundAmount < reversed) {
    console.log(`Skipping an older refund notice for gift transaction ${giftTransaction.id}`)
    return
  }

  try {
    // Record the refund in our gift transaction
    await tx.giftTransaction.update({
      data: {
        metadata: {
          ...billingMetadata(giftTransaction.metadata),
          refundAmount: refundAmount.toString(),
          refundId: charge.refunds?.data?.[0]?.id ?? null,
          refundProportion: refundProportion.toString(),
          refundedAt: new Date().toISOString(),
        },
        updatedAt: new Date(),
      },
      where: { id: giftTransaction.id },
    })

    // For customer balance credits, create a positive balance transaction to offset the credit
    // This effectively "cancels out" the original negative credit amount
    if (refundAmount > reversed) {
      const balanceTransaction = await stripe.customers.createBalanceTransaction(customerId, {
        // Positive amount to reverse the credit
        amount: refundAmount - reversed,
        currency: giftTransaction.currency,
        description: `Refund of gift credit from ${giftTransaction.giftSubscription?.senderName || 'Anonymous'}`,
        metadata: {
          isRefund: 'true',
          originalTransactionId: giftTransaction.id,
          refundId: charge.refunds?.data?.[0]?.id ?? null,
          refundedAt: new Date().toISOString(),
        },
      })

      console.log(
        `Successfully created balance transaction ${balanceTransaction.id} to reverse gift credit`,
      )
    }

    // If this was a full refund, also mark the gift subscription record as canceled
    if (charge.refunded && giftTransaction.giftSubscriptionId) {
      await tx.subscription.updateMany({
        data: {
          metadata: {
            refundId: charge.refunds?.data?.[0]?.id ?? null,
            refundedAt: new Date().toISOString(),
          },
          status: SubscriptionStatus.CANCELED,
          updatedAt: new Date(),
        },
        where: {
          giftDetails: {
            id: giftTransaction.giftSubscriptionId,
          },
        },
      })

      console.log(
        `Marked gift subscription ${giftTransaction.giftSubscriptionId} as canceled due to refund`,
      )
    }
  } catch (error) {
    reportError('Error processing gift credit refund', error)
    // Rethrow to be caught by withErrorHandling
    throw error
  }
}

const reverseEstimatedGiftCredit = async function reverseEstimatedGiftCredit(
  charge: Stripe.Charge,
  session: Stripe.Checkout.Session,
  paymentIntent: string,
  customerId: string,
): Promise<void> {
  const { metadata } = session
  if (!metadata || !metadata.giftQuantity) {
    return
  }
  const { giftType } = metadata
  if (giftType !== 'annual' && giftType !== 'lifetime' && giftType !== 'monthly') {
    return
  }
  try {
    const giftQuantity = Math.trunc(Number(metadata.giftQuantity)) || 1

    // Calculate an approximate refund amount based on standard pricing
    const priceMap = {
      annual:
        Math.trunc(Number(process.env.ANNUAL_SUBSCRIPTION_PRICE_CENTS ?? '4800')) * giftQuantity,
      lifetime:
        Math.trunc(Number(process.env.LIFETIME_SUBSCRIPTION_PRICE_CENTS ?? '30000')) * giftQuantity,
      monthly:
        Math.trunc(Number(process.env.MONTHLY_SUBSCRIPTION_PRICE_CENTS ?? '500')) * giftQuantity,
    }

    const refundAmount = priceMap[giftType] || 0
    const refundProportion = charge.amount_refunded / charge.amount
    const reversed = await reversedSoFar(customerId, 'checkoutSessionId', session.id)
    const finalRefundAmount = Math.round(refundAmount * refundProportion) - reversed

    console.log(`Calculated estimated refund amount: ${finalRefundAmount}`)

    if (finalRefundAmount > 0) {
      const balanceTransaction = await stripe.customers.createBalanceTransaction(customerId, {
        amount: finalRefundAmount,
        currency: 'usd',
        description: `Refund of estimated gift credit from ${metadata.giftSenderName || 'Anonymous'}`,
        metadata: {
          checkoutSessionId: session.id,
          isEstimated: 'true',
          isRefund: 'true',
          paymentIntentId: paymentIntent,
          refundId: charge.refunds?.data?.[0]?.id ?? null,
          refundedAt: new Date().toISOString(),
        },
      })

      console.log(`Created estimated balance transaction ${balanceTransaction.id} for refund`)
    } else {
      console.log('No further gift credit to reverse, skipping balance transaction')
    }
  } catch (error) {
    reportError('Error creating estimated balance transaction for refund', error)
  }
}

const handleGiftCreditRefund = async function handleGiftCreditRefund(
  charge: Stripe.Charge,
  tx: Prisma.TransactionClient,
): Promise<void> {
  // Only process full or partial refunds
  if (charge.amount_refunded <= 0) {
    console.log(`Skipping charge ${charge.id}: no refund amount`)
    return
  }

  // Find the checkout session associated with this charge
  const paymentIntent = normalizeStripeId(charge.payment_intent)

  if (!isPresentStripeId(paymentIntent)) {
    console.log(`Skipping charge ${charge.id}: no payment intent`)
    return
  }

  console.log(`Looking up checkout session for payment intent ${paymentIntent}`)
  const sessions = await stripe.checkout.sessions.list({
    limit: 1,
    payment_intent: paymentIntent,
  })

  if (sessions.data.length === 0) {
    console.log(`No checkout session found for payment intent ${paymentIntent}`)
    return
  }

  const [session] = sessions.data
  console.log(`Found checkout session ${session.id} for payment intent ${paymentIntent}`)

  // Verify this is a gift
  if (session.metadata?.isGift !== 'true') {
    console.log(`Checkout session ${session.id} is not a gift`)
    return
  }

  const recipientUserId = session.metadata?.recipientUserId
  if (!recipientUserId) {
    console.log(`Checkout session ${session.id} has no recipientUserId`)
    return
  }

  // Find the recipient's customer ID
  const user = await tx.user.findUnique({
    include: {
      subscription: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        where: {
          stripeCustomerId: { not: null },
        },
      },
    },
    where: { id: recipientUserId },
  })

  const customerId = user?.subscription[0]?.stripeCustomerId
  if (!isPresentStripeId(customerId)) {
    console.log(`No Stripe customer ID found for user ${recipientUserId}`)
    return
  }

  console.log(
    `Processing gift credit refund for recipient ${recipientUserId} with customer ${customerId}`,
  )

  // Two refunds of one gift can arrive together. Each must see what the other took back.
  await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${session.id}))`)

  // Look for the gift transaction record in our database
  const giftTransaction = await tx.giftTransaction.findFirst({
    include: {
      giftSubscription: true,
    },
    where: {
      OR: [
        { metadata: { equals: session.id, path: ['checkoutSessionId'] } },
        { metadata: { equals: paymentIntent, path: ['paymentIntentId'] } },
        { stripeSessionId: session.id },
      ],
    },
  })

  if (giftTransaction) {
    await reverseGiftCredit(charge, giftTransaction, customerId, tx)
    return
  }
  await reverseEstimatedGiftCredit(charge, session, paymentIntent, customerId)
}

const getUserIdFromPaymentIntent = async function getUserIdFromPaymentIntent(
  paymentIntentId: string,
  tx: Prisma.TransactionClient,
): Promise<string | null> {
  try {
    // First, try to get the payment intent
    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId)

    // Check if the payment intent has metadata with userId
    if (paymentIntent.metadata?.userId) {
      return paymentIntent.metadata.userId
    }

    // If no userId in metadata, check if there's a customer ID
    const customerId = normalizeStripeId(paymentIntent.customer)
    if (isPresentStripeId(customerId)) {
      // Look up the subscription with this customer ID
      const subscription = await tx.subscription.findFirst({
        orderBy: { createdAt: 'desc' },
        where: {
          stripeCustomerId: customerId,
        },
      })

      if (subscription?.userId !== undefined && subscription.userId !== '') {
        return subscription.userId
      }
    }

    // If we still don't have a userId, try to find it from checkout sessions
    const sessions = await stripe.checkout.sessions.list({
      limit: 1,
      payment_intent: paymentIntentId,
    })

    if (sessions.data.length > 0) {
      const [session] = sessions.data

      // Check if the session has client_reference_id (which is often the userId)
      if (session.client_reference_id !== null && session.client_reference_id !== '') {
        return session.client_reference_id
      }

      // Check session metadata
      if (session.metadata?.userId !== undefined && session.metadata.userId !== '') {
        return session.metadata.userId
      }
    }

    return null
  } catch (error) {
    reportError('Error finding the user for a payment', error, { paymentIntentId })
    return null
  }
}

const toRefundedCharge = function toRefundedCharge(charge: Stripe.Charge): RefundedCharge {
  return {
    amountRefunded: charge.amount_refunded,
    customerId: normalizeStripeId(charge.customer),
    id: charge.id,
    paymentIntentId: normalizeStripeId(charge.payment_intent),
    refundId: charge.refunds?.data.at(0)?.id ?? null,
    refunded: charge.refunded,
  }
}

const createRefundDependencies = function createRefundDependencies(
  tx: Prisma.TransactionClient,
): RefundDependencies {
  return {
    lookups: {
      findCheckoutSessionId: async (paymentIntentId) => {
        const sessions = await stripe.checkout.sessions.list({
          limit: 1,
          payment_intent: paymentIntentId,
        })
        return sessions.data.at(0)?.id ?? null
      },
      // The charge no longer links to its invoice in the pinned API version, so go through the
      // Invoice payment that settled the charge's payment intent.
      findInvoiceSubscriptionId: async (paymentIntentId) => {
        const payments = await stripe.invoicePayments.list({
          limit: 1,
          payment: { payment_intent: paymentIntentId, type: 'payment_intent' },
        })
        const reference = payments.data.at(0)?.invoice
        const invoiceId = reference instanceof Object ? reference.id : reference
        if (invoiceId === undefined) {
          return null
        }

        const invoice = await stripe.invoices.retrieve(invoiceId)
        return findInvoiceSubscriptionId(invoice)
      },
    },
    store: {
      findSubscriptions: async (userId, customerId) =>
        await tx.subscription.findMany({
          select: {
            id: true,
            metadata: true,
            status: true,
            stripeSubscriptionId: true,
            transactionType: true,
          },
          where: { stripeCustomerId: customerId, userId },
        }),
      updateSubscription: async (id, update) => {
        await tx.subscription.update({
          data: { ...update, updatedAt: new Date() },
          where: { id },
        })
      },
    },
  }
}

const processSubscriptionRefund = async function processSubscriptionRefund(
  userId: string,
  charge: Stripe.Charge,
  tx: Prisma.TransactionClient,
): Promise<void> {
  await applyChargeRefund(
    { charge: toRefundedCharge(charge), userId },
    createRefundDependencies(tx),
  )
}

export const handleChargeRefunded = async function handleChargeRefunded(
  charge: Stripe.Charge,
  tx: Prisma.TransactionClient,
): Promise<boolean> {
  console.log(`Processing refund for charge ${charge.id}, amount: ${charge.amount_refunded}`)

  if (charge.metadata?.isGift === 'true') {
    return (
      (await withErrorHandling(
        async () => {
          await handleGiftCreditRefund(charge, tx)
        },
        `handleGiftCreditRefund(${charge.id})`,
        charge.metadata.gifterId || 'system',
      )) !== null
    )
  }

  const userId = charge.metadata?.userId
  if (userId) {
    return (
      (await withErrorHandling(
        async () => {
          await processSubscriptionRefund(userId, charge, tx)
        },
        `handleChargeRefunded(${charge.id})`,
        userId,
      )) !== null
    )
  }

  const paymentIntentId = normalizeStripeId(charge.payment_intent)
  if (!isPresentStripeId(paymentIntentId)) {
    console.log(`Unable to process refund for charge ${charge.id}: no userId or payment_intent`)
    return false
  }

  return (
    (await withErrorHandling(
      async () => {
        if (await isGiftPayment(paymentIntentId)) {
          await handleGiftCreditRefund(charge, tx)
          return
        }

        const resolvedUserId = await getUserIdFromPaymentIntent(paymentIntentId, tx)
        if (resolvedUserId === null || resolvedUserId === '') {
          console.log(`Unable to find userId for payment intent ${paymentIntentId}`)
          return
        }
        await processSubscriptionRefund(resolvedUserId, charge, tx)
      },
      `handleChargeRefunded(${charge.id})`,
      'system',
    )) !== null
  )
}
