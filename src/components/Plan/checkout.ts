import { z } from 'zod'

import { createPaypalCheckout } from '@/lib/paypal-client'
import { createCheckoutSession } from '@/lib/stripe'
import { isLiveStripeSubscription } from '@/lib/stripe/live-subscription'
import {
  getCurrentPeriod,
  getPriceId,
  isPaypalSubscription,
  isSubscriptionActive,
} from '@/utils/subscription'
import type { SubscriptionRow } from '@/utils/subscription'
import { SubscriptionTier } from '@/utils/subscription-enums'

import type { PaymentMethod, Selection } from './resolve-payment-method'

type Subscription = Pick<
  SubscriptionRow,
  'metadata' | 'status' | 'stripePriceId' | 'stripeSubscriptionId' | 'transactionType'
>

const providerMetadata = z.object({
  isCryptoPayment: z.union([z.boolean(), z.string()]).optional(),
  priceType: z.string().optional(),
})

const subscriptionMethod = function subscriptionMethod(
  subscription: Subscription,
  flag: boolean | string | undefined,
): PaymentMethod {
  if (isPaypalSubscription(subscription)) {
    return 'paypal'
  }

  // Crypto and card prices currently share Stripe IDs. Never infer crypto from a shared ID.
  if (
    flag === true ||
    flag === 'true' ||
    subscription.stripeSubscriptionId?.startsWith('crypto_') === true
  ) {
    return 'crypto'
  }
  const priceId = subscription.stripePriceId
  const period = getCurrentPeriod(priceId)
  if (
    priceId !== '' &&
    priceId === getPriceId(SubscriptionTier.PRO, period, true) &&
    priceId !== getPriceId(SubscriptionTier.PRO, period, false)
  ) {
    return 'crypto'
  }
  return 'card'
}

export const currentSelection = function currentSelection(
  subscription: Subscription | null,
): Selection | null {
  if (subscription === null) {
    return null
  }
  const lifetime = subscription.transactionType === 'LIFETIME'
  if (!lifetime && !isLiveStripeSubscription(subscription) && !isSubscriptionActive(subscription)) {
    return null
  }
  const metadata = providerMetadata.safeParse(subscription.metadata).data
  const method = subscriptionMethod(subscription, metadata?.isCryptoPayment)
  if (lifetime) {
    return { method, period: 'lifetime' }
  }
  // Skip gift and grace-period records that have no billing agreement to manage.
  if (method === 'card' && (subscription.stripeSubscriptionId ?? '') === '') {
    return null
  }
  if (method === 'paypal' && metadata?.priceType === 'annual') {
    return { method, period: 'annual' }
  }
  return { method, period: getCurrentPeriod(subscription.stripePriceId) }
}

export type CheckoutAction =
  | 'dashboard'
  | 'lifetime'
  | 'manage-card'
  | 'manage-paypal'
  | 'paid-time-left'
  | 'pay-invoice'
  | 'subscribe'
  | 'change'

export const checkoutAction = function checkoutAction(
  tier: SubscriptionTier,
  current: Selection | null,
  selection: Selection,
  paidUntil: Date | null = null,
): CheckoutAction {
  if (tier === SubscriptionTier.FREE) {
    return 'dashboard'
  }
  if (current === null) {
    return 'subscribe'
  }
  if (current.period === 'lifetime') {
    return 'lifetime'
  }
  if (paidUntil !== null && selection.period !== 'lifetime') {
    return 'paid-time-left'
  }
  if (selection.method !== current.method || selection.period === 'lifetime') {
    return 'change'
  }
  if (current.method === 'card') {
    return 'manage-card'
  }
  if (current.period !== selection.period) {
    return 'change'
  }
  return current.method === 'paypal' ? 'manage-paypal' : 'pay-invoice'
}

export const isNewCardSubscription = (action: CheckoutAction, selection: Selection) =>
  action === 'subscribe' && selection.method === 'card' && selection.period !== 'lifetime'

const checkoutResponse = z.object({ url: z.string().min(1) })

const providerUrl = function providerUrl({ url }: { url: string }): string {
  if (new URL(url).protocol !== 'https:') {
    throw new Error('Invalid payment URL')
  }
  return url
}

const billingUrl = async function billingUrl(path: string): Promise<string> {
  const response = await fetch(path, { method: 'POST' })
  if (!response.ok) {
    throw new Error('Could not open billing')
  }
  return providerUrl(checkoutResponse.parse(await response.json()))
}

export const checkoutUrl = async function checkoutUrl(
  action: CheckoutAction,
  selection: Selection,
  userId: string,
  expectHolidayOffer?: true,
): Promise<string> {
  if (action === 'dashboard' || action === 'lifetime' || action === 'paid-time-left') {
    return '/dashboard'
  }
  if (action === 'manage-paypal') {
    return 'https://www.paypal.com/myaccount/autopay/'
  }
  if (action === 'manage-card') {
    return await billingUrl('/api/stripe/portal')
  }
  if (action === 'pay-invoice') {
    return await billingUrl('/api/stripe/crypto-invoice')
  }

  const { method, period } = selection
  if (method === 'paypal') {
    return providerUrl(await createPaypalCheckout(period))
  }
  const priceId = getPriceId(SubscriptionTier.PRO, period, method === 'crypto')
  const response = await createCheckoutSession(
    priceId,
    userId,
    method === 'crypto' ? 'crypto' : undefined,
    isNewCardSubscription(action, selection) ? expectHolidayOffer : undefined,
  )
  return providerUrl(response)
}
