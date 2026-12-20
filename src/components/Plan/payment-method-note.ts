import type { PricePeriod } from '@/utils/subscription'

import type { PaymentMethod } from './resolve-payment-method'

export const providers: Record<PaymentMethod, string> = {
  card: 'Stripe',
  crypto: 'NOWPayments',
  paypal: 'PayPal',
}

export const noteFor = function noteFor(method: PaymentMethod, period: PricePeriod): string {
  if (period === 'lifetime') {
    return 'One payment for lifetime access. No renewal.'
  }
  const interval = period === 'annual' ? 'year' : 'month'
  if (method === 'crypto') {
    return `Pay a new invoice each ${interval} to renew. No automatic charges or free trial.`
  }
  const renewal = `Renews automatically every ${interval} until canceled.`
  return method === 'paypal' ? `${renewal} No free trial.` : renewal
}
