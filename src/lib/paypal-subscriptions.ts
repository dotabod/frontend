import { Prisma, SubscriptionStatus, TransactionType } from '@prisma/client'
import type { PayPalOrder, Subscription } from '@prisma/client'
import { z } from 'zod'

import prisma from '@/lib/db'
import { cancelSubscription, getSubscription, listPayments } from '@/lib/paypal'
import type { PayPalCaptureResult, PayPalSubscriptionDetails } from '@/lib/paypal'
import { reportError } from '@/lib/report-error'
import { billingMetadata } from '@/lib/stripe/utils/billing-facts'

const nonemptyString = z.string().min(1)
const DAY_MS = 24 * 60 * 60 * 1000
const REFUNDED = 'REFUNDED'

// PayPal's events can arrive together and out of order, so one user's changes run one at a time.
const lockBilling = async (tx: Prisma.TransactionClient, userId: string): Promise<void> => {
  const key = `paypal:${userId}`
  await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`)
}

const revokedPaymentAt = function revokedPaymentAt(metadata: Prisma.JsonValue): Date | null {
  const time = z.iso.datetime().safeParse(billingMetadata(metadata).revokedPaymentAt).data
  return time === undefined ? null : new Date(time)
}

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

const periodEndFrom = function periodEndFrom(start: Date, priceType: string): Date {
  const end = new Date(start)
  if (priceType === 'annual') {
    end.setFullYear(end.getFullYear() + 1)
  } else {
    end.setMonth(end.getMonth() + 1)
  }
  return end
}

// PayPal's details plus whether it named any payment at all, successful or not.
type BillingDetails = PayPalSubscriptionDetails & { paymentsKnown: boolean }
type StoredPlan = Pick<Subscription, 'currentPeriodEnd' | 'status'>
type PlanState = StoredPlan & Pick<Subscription, 'cancelAtPeriodEnd'>

// PayPal drops the next billing time once a subscription is canceled, so the paid period comes
// from the last payment. The stored end can be one unpaid period ahead, or older than a renewal.
const canceledPlanState = function canceledPlanState(
  { lastPaymentTime, paymentsKnown }: BillingDetails,
  priceType: string,
  stored: StoredPlan | null,
): PlanState {
  const storedEnd = stored?.currentPeriodEnd ?? null
  // An ended plan stays ended unless a later payment bought more time.
  const ended =
    stored?.status === SubscriptionStatus.CANCELED &&
    (storedEnd === null || lastPaymentTime === null || new Date(lastPaymentTime) <= storedEnd)
  // With no payment on record either way, nothing shows that the stored period was not paid.
  if (!paymentsKnown && !ended && storedEnd !== null && storedEnd > new Date()) {
    reportError('PayPal lists no payments for a canceled subscription', null, {})
    return {
      cancelAtPeriodEnd: true,
      currentPeriodEnd: storedEnd,
      status: stored?.status ?? SubscriptionStatus.CANCELED,
    }
  }
  if (lastPaymentTime === null || ended) {
    return {
      cancelAtPeriodEnd: true,
      currentPeriodEnd: storedEnd ?? new Date(),
      status: SubscriptionStatus.CANCELED,
    }
  }
  const lastPayment = new Date(lastPaymentTime)
  let paidThrough = periodEndFrom(lastPayment, priceType)
  if (storedEnd !== null && storedEnd > lastPayment && storedEnd < paidThrough) {
    paidThrough = storedEnd
  }
  return {
    cancelAtPeriodEnd: true,
    currentPeriodEnd: paidThrough,
    status: paidThrough > new Date() ? SubscriptionStatus.ACTIVE : SubscriptionStatus.CANCELED,
  }
}

const planState = function planState(
  details: BillingDetails,
  priceType: string,
  stored: StoredPlan | null,
  revokedAt: Date | null,
): PlanState {
  // The refunded payment and the last payment can differ by moments. Bills are a month apart.
  if (
    revokedAt !== null &&
    (details.lastPaymentTime === null ||
      new Date(details.lastPaymentTime).getTime() <= revokedAt.getTime() + DAY_MS)
  ) {
    return {
      cancelAtPeriodEnd: true,
      currentPeriodEnd: new Date(
        Math.min(stored?.currentPeriodEnd?.getTime() ?? Date.now(), Date.now()),
      ),
      status: SubscriptionStatus.CANCELED,
    }
  }
  if (details.status === 'CANCELLED') {
    return canceledPlanState(details, priceType, stored)
  }
  return {
    cancelAtPeriodEnd: false,
    currentPeriodEnd:
      details.nextBillingTime !== null && details.nextBillingTime !== ''
        ? new Date(details.nextBillingTime)
        : periodEndFrom(new Date(), priceType),
    status: mapStatus(details.status),
  }
}

// A canceled subscription keeps the time it paid for, so its payment list decides. PayPal may leave
// the last payment out of the details, and the details never say that it was refunded.
const withLastPayment = async function withLastPayment(
  details: PayPalSubscriptionDetails,
  priceType: string,
  revokedAt: Date | null,
): Promise<BillingDetails> {
  if (details.status !== 'CANCELLED' && (details.lastPaymentTime !== null || revokedAt === null)) {
    return { ...details, paymentsKnown: true }
  }
  const payments = await listPayments(details.id, priceType)
  if (payments.length === 0) {
    return { ...details, paymentsKnown: details.lastPaymentTime !== null }
  }
  const latest = payments.find(({ outcome }) => outcome === 'paid')
  return { ...details, paymentsKnown: true, lastPaymentTime: latest?.paidAt.toISOString() ?? null }
}

type SyncResult = 'done' | 'missing' | 'outdated'

const syncOnce = async function syncOnce(paypalSubscriptionId: string): Promise<SyncResult> {
  const record = await prisma.payPalSubscription.findUnique({
    where: { paypalSubscriptionId },
  })
  if (!record) {
    reportError('PayPal subscription has no local record', null, { paypalSubscriptionId })
    return 'missing'
  }

  const { userId } = record
  const metadata = billingMetadata(record.metadata)
  const priceType = nonemptyString.safeParse(metadata.priceType).data ?? 'monthly'
  const details = await withLastPayment(
    await getSubscription(paypalSubscriptionId),
    priceType,
    revokedPaymentAt(record.metadata),
  )
  const stripePriceId = nonemptyString.safeParse(metadata.stripePriceId).data ?? null
  const stripeSubscriptionId = `paypal_${paypalSubscriptionId}`

  return await prisma.$transaction(async (tx): Promise<SyncResult> => {
    await lockBilling(tx, userId)
    const locked = await tx.payPalSubscription.findUnique({
      select: { lastWebhookAt: true, metadata: true },
      where: { paypalSubscriptionId },
    })
    if (!locked) {
      // The account was deleted while PayPal answered.
      return 'done'
    }
    if (locked.lastWebhookAt?.getTime() !== record.lastWebhookAt?.getTime()) {
      // Another event was saved after this one asked PayPal, so its answer may be old.
      return 'outdated'
    }
    const stored = await tx.subscription.findUnique({
      select: { currentPeriodEnd: true, status: true },
      where: { stripeSubscriptionId },
    })
    const plan = planState(details, priceType, stored, revokedPaymentAt(locked.metadata))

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
        ...plan,
        metadata: {
          paymentProvider: 'paypal',
          paypalSubscriptionId,
          priceType,
        },
        stripePriceId,
        stripeSubscriptionId,
        tier: 'PRO',
        transactionType: TransactionType.RECURRING,
        userId,
      },
      update: {
        ...plan,
        metadata: {
          paymentProvider: 'paypal',
          paypalSubscriptionId,
          priceType,
        },
        stripePriceId,
        updatedAt: new Date(),
      },
      where: { stripeSubscriptionId },
    })
    return 'done'
  })
}

const SYNC_ATTEMPTS = 5

export const syncPaypalSubscription = async function syncPaypalSubscription(
  paypalSubscriptionId: string,
): Promise<boolean> {
  for (let attempt = 1; attempt <= SYNC_ATTEMPTS; attempt += 1) {
    // oxlint-disable-next-line no-await-in-loop -- Only an outdated answer is asked for again.
    const result = await syncOnce(paypalSubscriptionId)
    if (result !== 'outdated') {
      return result === 'done'
    }
  }
  throw new Error('PayPal subscription kept changing while it was synced')
}

/**
 * Ends access that a refunded or disputed payment bought. The payment's date is kept, so a late or
 * repeated event cannot restore access, while a newer payment can.
 */
export const revokeSubscriptionPayment = async function revokeSubscriptionPayment(
  paypalSubscriptionId: string,
  paidAt: Date,
): Promise<void> {
  const found = await prisma.$transaction(async (tx) => {
    const where = { paypalSubscriptionId }
    const record = await tx.payPalSubscription.findUnique({ select: { userId: true }, where })
    if (!record) {
      return false
    }
    await lockBilling(tx, record.userId)
    const locked = await tx.payPalSubscription.findUnique({ select: { metadata: true }, where })
    if (!locked) {
      return false
    }
    const revokedAt = revokedPaymentAt(locked.metadata)
    if (revokedAt === null || revokedAt < paidAt) {
      await tx.payPalSubscription.update({
        data: {
          lastWebhookAt: new Date(),
          metadata: {
            ...billingMetadata(locked.metadata),
            revokedPaymentAt: paidAt.toISOString(),
          },
        },
        where,
      })
    }
    return true
  })
  if (found) {
    await syncPaypalSubscription(paypalSubscriptionId)
  }
}

/** Ends lifetime access once the user has no paid PayPal order left. */
export const revokeLifetimeOrder = async function revokeLifetimeOrder(
  order: Pick<PayPalOrder, 'id' | 'userId'>,
): Promise<void> {
  const { id, userId } = order
  await prisma.$transaction(async (tx) => {
    await lockBilling(tx, userId)
    await tx.payPalOrder.updateMany({
      data: { lastWebhookAt: new Date(), status: REFUNDED },
      where: { id },
    })
    const paidOrders = await tx.payPalOrder.count({ where: { status: 'COMPLETED', userId } })
    if (paidOrders > 0) {
      return
    }
    await tx.subscription.updateMany({
      data: {
        currentPeriodEnd: new Date(),
        status: SubscriptionStatus.CANCELED,
        updatedAt: new Date(),
      },
      where: {
        metadata: { equals: 'paypal', path: ['paymentProvider'] },
        status: SubscriptionStatus.ACTIVE,
        transactionType: TransactionType.LIFETIME,
        userId,
      },
    })
  })
}

/** Stops renewal after a cancellation in PayPal and keeps access for the time already paid. */
export const cancelPaypalRenewal = async function cancelPaypalRenewal(
  paypalSubscriptionId: string,
): Promise<void> {
  // Deleting an account cancels its PayPal subscription and removes the record.
  const record = await prisma.payPalSubscription.findUnique({
    select: { id: true },
    where: { paypalSubscriptionId },
  })
  if (record) {
    await syncPaypalSubscription(paypalSubscriptionId)
  }
}

export const markPaypalSubscriptionInactive = async function markPaypalSubscriptionInactive(
  paypalSubscriptionId: string,
  status: SubscriptionStatus,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const record = await tx.payPalSubscription.findUnique({
      select: { userId: true },
      where: { paypalSubscriptionId },
    })
    if (record) {
      await lockBilling(tx, record.userId)
    }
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
    await lockBilling(tx, order.userId)
    const locked = await tx.payPalOrder.findUnique({
      select: { status: true },
      where: { paypalOrderId: order.paypalOrderId },
    })
    // Reopening PayPal's return link must not grant a refunded purchase again.
    if (!locked || locked.status === REFUNDED) {
      return
    }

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
