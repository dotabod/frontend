import type { SubscriptionTier } from '@prisma/client'

import type { PricePeriod } from '@/utils/subscription'

export type PaymentMethod = 'card' | 'paypal' | 'crypto'

export interface PaymentOptions {
  cryptoEnabled: boolean
  paypalEnabled: boolean
}

export interface Selection {
  method: PaymentMethod
  period: PricePeriod
}

export const isRussianLocale = function isRussianLocale(
  ...locales: (string | null | undefined)[]
): boolean {
  return locales.some((locale) => locale?.toLowerCase().split(/[-_]/u)[0] === 'ru')
}

export const isMethodEnabled = function isMethodEnabled(
  method: PaymentMethod,
  options: PaymentOptions,
): boolean {
  if (method === 'crypto') {
    return options.cryptoEnabled
  }
  return method === 'card' || options.paypalEnabled
}

export const resolvePaymentMethod = function resolvePaymentMethod({
  userPicked,
  current,
  ...options
}: PaymentOptions & {
  userPicked: PaymentMethod | null
  current?: PaymentMethod
}): PaymentMethod {
  if (userPicked !== null && isMethodEnabled(userPicked, options)) {
    return userPicked
  }
  if (current !== undefined && isMethodEnabled(current, options)) {
    return current
  }
  return 'card'
}

interface CheckoutQuery {
  plan?: string | string[]
  period?: string | string[]
  crypto?: string | string[]
  paypal?: string | string[]
}

// Existing Twitch callbacks omit the method for a card payment.
const restoredPaymentMethod = function restoredPaymentMethod({
  crypto,
  paypal,
}: CheckoutQuery): PaymentMethod {
  if (crypto === 'true') {
    return 'crypto'
  }
  return paypal === 'true' ? 'paypal' : 'card'
}

export const restoredSelection = function restoredSelection(
  query: CheckoutQuery,
  tier: SubscriptionTier,
): Selection | null {
  const { plan, period, crypto, paypal } = query
  if (plan !== tier || (period !== 'monthly' && period !== 'annual' && period !== 'lifetime')) {
    return null
  }
  if (crypto !== undefined && (crypto !== 'true' || paypal !== undefined)) {
    return null
  }
  if (paypal !== undefined && paypal !== 'true') {
    return null
  }
  return { method: restoredPaymentMethod(query), period }
}

export const signInCallback = function signInCallback(
  tier: SubscriptionTier,
  { period, method }: Selection,
  expectHolidayOffer?: true,
): string {
  const params = new URLSearchParams({ plan: tier })
  params.set('period', period)
  if (method !== 'card') {
    params.set(method, 'true')
  } else if (expectHolidayOffer && period !== 'lifetime' && tier === 'PRO') {
    params.set('holiday', 'true')
  }
  return `/dashboard/billing?${params.toString()}`
}
