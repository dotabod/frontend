import { Stripe } from 'stripe'

let instance: Stripe | null = null

const getStripe = function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY
  if (key === undefined || key === '') {
    throw new Error('Missing STRIPE_SECRET_KEY environment variable')
  }
  instance ??= new Stripe(key, {
    // Stay on the version our checkout and webhook code was written for. Newer ones reject
    // `payment_method_types` and move a promotion's coupon.
    // @ts-expect-error -- The SDK only types its own latest API version.
    apiVersion: '2025-03-31.basil',
    typescript: true,
  })
  return instance
}

// A separate prototype gives the proxy its own target without instantiating Stripe
// or exposing the SDK's shared prototype to writes through the proxy.
class StripeProxyTarget extends Stripe {}

export const stripe = new Proxy(StripeProxyTarget.prototype, {
  get(_target, property: keyof Stripe) {
    const client = getStripe()
    // Accessors and methods must use the actual Stripe instance as their receiver.
    const value: unknown = client[property]
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- The SDK exposes both methods and plain properties here.
    if (typeof value === 'function') {
      const method: unknown = value.bind(client)
      return method
    }
    return value
  },
})
