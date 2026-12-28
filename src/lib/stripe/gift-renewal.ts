import type Stripe from 'stripe'
import { z } from 'zod'

import { calculateGiftEndDate } from '@/lib/gift-subscription'

export const giftRenewalSchema = z.object({ endsAt: z.iso.datetime().nullable() })

type PaymentSource = string | { id: string } | null

/** The parts of a Stripe subscription, with its customer expanded, that decide if it can renew. */
export interface GiftPlan {
  cancel_at_period_end: boolean
  customer:
    | string
    | Stripe.DeletedCustomer
    | {
        balance: number
        default_source: PaymentSource
        invoice_settings: { default_payment_method: PaymentSource }
      }
  default_payment_method: PaymentSource
  default_source: PaymentSource
  items: {
    data: {
      current_period_end: number
      price: { recurring: { interval: string } | null; unit_amount: number | null }
    }[]
  }
}

/**
 * When a gifted plan stops because nothing can pay for it. Null means that it can renew, or that
 * the member already chose to end it.
 */
export const giftEndsAt = function giftEndsAt(subscription: GiftPlan): Date | null {
  const { customer } = subscription
  if (!(customer instanceof Object) || 'deleted' in customer) {
    return null
  }
  const paymentMethod =
    subscription.default_payment_method ??
    subscription.default_source ??
    customer.invoice_settings.default_payment_method ??
    customer.default_source
  const item = subscription.items.data.at(0)
  const amount = item?.price.unit_amount ?? 0
  if (
    subscription.cancel_at_period_end ||
    paymentMethod !== null ||
    item === undefined ||
    amount <= 0
  ) {
    return null
  }
  // Stripe keeps credit as a negative balance and spends it on the next invoices.
  const paidPeriods = Math.floor(Math.max(0, -customer.balance) / amount)
  return calculateGiftEndDate(
    item.price.recurring?.interval === 'year' ? 'annual' : 'monthly',
    paidPeriods,
    new Date(item.current_period_end * 1000),
  )
}
