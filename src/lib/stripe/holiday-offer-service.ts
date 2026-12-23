import type Stripe from 'stripe'

import prisma from '@/lib/db'
import { reportError } from '@/lib/report-error'
import { stripe } from '@/lib/stripe-server'
import { isInGracePeriod } from '@/utils/subscription'

import { getCheckoutPricePeriod } from './checkout-prices'
import type { CheckoutPricePeriod } from './checkout-prices'
import { getHolidayCampaign, readPromotion, verifyHolidayOffer } from './holiday-campaign'
import type { CheckoutPrice, HolidayCatalog } from './holiday-campaign'
import type { HolidayOffer } from './holiday-offer'

type Customer = Pick<Stripe.Customer, 'balance' | 'id' | 'metadata'>
export type CustomerMatch = Pick<Stripe.ApiList<Customer>, 'data' | 'has_more'>

interface Viewer {
  email?: string | null
  id: string
  isImpersonating: boolean
}

interface HolidayBilling extends HolidayCatalog {
  findCustomers: (email: string) => Promise<CustomerMatch>
  hasLocalSubscription: (userId: string) => Promise<boolean>
  hasPaymentHistory: (customer: string) => Promise<boolean>
  hasStripeSubscription: (customer: string) => Promise<boolean>
}

export const holidayBilling: HolidayBilling = {
  findCustomers: async (email) => await stripe.customers.list({ email, limit: 1 }),
  getPrice: async (period) => {
    const id =
      period === 'annual'
        ? process.env.NEXT_PUBLIC_STRIPE_PRO_ANNUAL_PRICE_ID
        : process.env.NEXT_PUBLIC_STRIPE_PRO_MONTHLY_PRICE_ID
    if (id === undefined || id === '' || getCheckoutPricePeriod(id) !== period) {
      return null
    }
    return await stripe.prices.retrieve(id)
  },
  getPromotion: async (id) => readPromotion(await stripe.promotionCodes.retrieve(id)),
  hasLocalSubscription: async (userId) =>
    (await prisma.subscription.findFirst({ select: { id: true }, where: { userId } })) !== null,
  hasPaymentHistory: async (customer) => {
    const [payments, invoices] = await Promise.all([
      stripe.paymentIntents.list({ customer, limit: 1 }),
      stripe.invoices.list({ customer, limit: 1 }),
    ])
    return payments.data.length > 0 || invoices.data.length > 0
  },
  hasStripeSubscription: async (customer) => {
    const subscriptions = await stripe.subscriptions.list({ customer, limit: 1, status: 'all' })
    return subscriptions.data.length > 0
  },
}

// Checkout has already checked both local and Stripe subscriptions for the trial.
// The holiday code also requires an unambiguous customer with no payments or credits.
const isFirstPurchase = async (
  userId: string,
  match: CustomerMatch | null,
  billing: HolidayBilling,
) => {
  if (match === null || match.has_more || match.data.length > 1) {
    return false
  }
  const [customer] = match.data
  if (customer === undefined) {
    return true
  }
  const owner = customer.metadata.userId
  if (customer.balance !== 0 || (owner !== undefined && owner !== userId)) {
    return false
  }
  return !(await billing.hasPaymentHistory(customer.id))
}

// The offer is optional, so a failed check hides it. The failure still needs to be seen.
const withoutOffer = (cause: unknown): null => {
  reportError('Holiday offer check failed', cause)
  return null
}

const canShowOffer = async (viewer: Viewer, billing: HolidayBilling) => {
  const { id } = viewer
  const email = viewer.email ?? ''
  if (viewer.isImpersonating || !id || !email.trim() || isInGracePeriod()) {
    return false
  }
  if (await billing.hasLocalSubscription(id)) {
    return false
  }
  const match = await billing.findCustomers(email)
  const [customer] = match.data
  if (customer !== undefined && (await billing.hasStripeSubscription(customer.id))) {
    return false
  }
  return await isFirstPurchase(id, match, billing)
}

interface PublicPreview {
  key: string
  offer: HolidayOffer | null
  until: number
}

export const createHolidayPreview = (billing: HolidayBilling) => {
  // Keep one resolved, anonymous result per worker. Never cache an account decision,
  // share a pending request across Workers contexts or outlive a campaign change.
  let cached: PublicPreview | undefined
  return async function preview(
    getViewer: () => Promise<Viewer | null>,
  ): Promise<HolidayOffer | null> {
    const campaign = getHolidayCampaign()
    if (campaign === null) {
      return null
    }
    const viewer = await getViewer()
    if (viewer !== null) {
      return (await canShowOffer(viewer, billing))
        ? await verifyHolidayOffer(campaign, billing)
        : null
    }
    const key = JSON.stringify(campaign)
    if (cached?.key === key && Date.now() < cached.until) {
      return cached.offer
    }
    const offer = await verifyHolidayOffer(campaign, billing).catch(withoutOffer)
    const until = Math.min(Date.now() + 60_000, Date.parse(offer?.endsAt ?? campaign.offer.endsAt))
    cached = { key, offer, until }
    return offer
  }
}

interface CheckoutEligibility {
  customerMatch: CustomerMatch | null
  expectHolidayOffer?: boolean
  isNewSubscriber: boolean
  paymentMethod?: string
  period: CheckoutPricePeriod
  price: CheckoutPrice
  userId: string
}

const checkoutPromotion = async (input: CheckoutEligibility, billing: HolidayBilling) => {
  const { paymentMethod, period, price } = input
  if (!input.isNewSubscriber || period === 'lifetime') {
    return null
  }
  if (paymentMethod !== undefined && paymentMethod !== 'card' && paymentMethod !== 'stripe') {
    return null
  }
  const campaign = getHolidayCampaign()
  if (campaign === null || !campaign.offer.eligiblePeriods.includes(period)) {
    return null
  }
  if (!(await isFirstPurchase(input.userId, input.customerMatch, billing))) {
    return null
  }
  const offer = await verifyHolidayOffer(campaign, billing, { period, price })
  return offer === null ? null : campaign.promotionCodeId
}

type SessionParams = Omit<
  Stripe.Checkout.SessionCreateParams,
  'allow_promotion_codes' | 'discounts'
>
type CreateSession = (
  params: Stripe.Checkout.SessionCreateParams,
) => Promise<Pick<Stripe.Checkout.Session, 'discounts' | 'url'>>

export const createCardCheckout = async (
  params: SessionParams,
  input: CheckoutEligibility,
  billing: HolidayBilling,
  createSession: CreateSession,
): Promise<string | null> => {
  const promotionCode = await checkoutPromotion(input, billing).catch(withoutOffer)
  if (promotionCode === null) {
    if (input.expectHolidayOffer === true) {
      return null
    }
    const session = await createSession({ ...params, allow_promotion_codes: true })
    if (session.url === null) {
      throw new Error('Missing Stripe checkout URL')
    }
    return session.url
  }

  // Stripe can reject the last redemption after validation. Never retry at full price
  // or redirect to a session that does not confirm the advertised promotion.
  try {
    const session = await createSession({
      ...params,
      discounts: [{ promotion_code: promotionCode }],
    })
    const applied = session.discounts?.[0]?.promotion_code
    const appliedId = applied instanceof Object ? applied.id : applied
    return appliedId === promotionCode ? session.url : null
  } catch (error) {
    return withoutOffer(error)
  }
}
