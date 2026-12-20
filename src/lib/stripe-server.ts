import { Stripe } from 'stripe'

let instance: Stripe | null = null

const getStripe = function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY
  if (key === undefined || key === '') {
    throw new Error('Missing STRIPE_SECRET_KEY environment variable')
  }
  instance ??= new Stripe(key, {
    apiVersion: '2025-03-31.basil',
    typescript: true,
  })
  return instance
}

type StripeMember = Stripe[keyof Stripe]
const isStripeMethod = function isStripeMethod(
  value: StripeMember,
): value is Extract<StripeMember, CallableFunction> {
  return typeof value === 'function'
}

// A separate prototype gives the proxy its own target without instantiating Stripe
// or exposing the SDK's shared prototype to writes through the proxy.
class StripeProxyTarget extends Stripe {}

export const stripe = new Proxy(StripeProxyTarget.prototype, {
  get(_target, property: keyof Stripe) {
    const client = getStripe()
    // Accessors and methods must use the actual Stripe instance as their receiver.
    const value = client[property]
    return isStripeMethod(value) ? value.bind(client) : value
  },
})
