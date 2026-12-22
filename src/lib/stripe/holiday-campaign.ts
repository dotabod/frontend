import type Stripe from 'stripe'
import { z } from 'zod'

import type { CheckoutPricePeriod } from './checkout-prices'
import { holidayOfferSchema } from './holiday-offer'
import type { HolidayOffer, HolidayPeriod } from './holiday-offer'

const campaignSchema = z.object({
  offer: holidayOfferSchema,
  promotionCodeId: z.string().regex(/^promo_[a-zA-Z0-9]{1,128}$/u),
})

type Campaign = z.infer<typeof campaignSchema>

const isOfferActive = (offer: HolidayOffer) => {
  const now = Date.now()
  return Date.parse(offer.startsAt) <= now && now < Date.parse(offer.endsAt)
}

export const getHolidayCampaign = (): Campaign | null => {
  const promotionCodeId = process.env.STRIPE_HOLIDAY_PROMOTION_CODE_ID
  if (promotionCodeId === undefined || promotionCodeId === '') {
    return null
  }
  const periods = process.env.STRIPE_HOLIDAY_PERIODS ?? 'monthly,annual'
  const parsed = campaignSchema.safeParse({
    offer: {
      code: process.env.STRIPE_HOLIDAY_CODE,
      eligiblePeriods: periods.split(',').map((period) => period.trim()),
      endsAt: process.env.STRIPE_HOLIDAY_ENDS_AT,
      label: process.env.STRIPE_HOLIDAY_LABEL,
      provider: 'stripe',
      startsAt: process.env.STRIPE_HOLIDAY_STARTS_AT,
    },
    promotionCodeId,
  })
  if (!parsed.success || !isOfferActive(parsed.data.offer)) {
    return null
  }
  const { eligiblePeriods } = parsed.data.offer
  return new Set(eligiblePeriods).size === eligiblePeriods.length ? parsed.data : null
}

export type CheckoutPrice = Pick<Stripe.Price, 'active' | 'currency' | 'product' | 'type'> & {
  recurring: Pick<Stripe.Price.Recurring, 'interval' | 'interval_count'> | null
}

export const isConfiguredCheckoutPrice = (
  price: CheckoutPrice,
  period: CheckoutPricePeriod,
): boolean => {
  if (!price.active || price.currency !== 'usd') {
    return false
  }
  if (period === 'lifetime') {
    return price.type === 'one_time'
  }
  return (
    price.type === 'recurring' &&
    price.recurring?.interval === (period === 'monthly' ? 'month' : 'year') &&
    price.recurring.interval_count === 1
  )
}

type Promotion = Pick<
  Stripe.PromotionCode,
  | 'active'
  | 'code'
  | 'customer'
  | 'expires_at'
  | 'id'
  | 'max_redemptions'
  | 'restrictions'
  | 'times_redeemed'
> & { coupon: z.infer<typeof promotionCoupon>['coupon'] }

// Our pinned API version returns the coupon on the promotion itself. The SDK types a later
// version, which nests it under `promotion`.
const promotionCoupon = z.object({
  coupon: z.object({
    applies_to: z.object({ products: z.array(z.string()) }).optional(),
    currency: z.string().nullable(),
    max_redemptions: z.number().nullable(),
    redeem_by: z.number().nullable(),
    times_redeemed: z.number(),
    valid: z.boolean(),
  }),
})

export const readPromotion = (promotion: Stripe.PromotionCode): Promotion => ({
  ...promotion,
  coupon: promotionCoupon.parse(promotion).coupon,
})

export interface HolidayCatalog {
  getPrice: (period: HolidayPeriod) => Promise<CheckoutPrice | null>
  getPromotion: (id: string) => Promise<Promotion>
}

const hasRedemptions = (item: Pick<Promotion, 'max_redemptions' | 'times_redeemed'>) =>
  item.max_redemptions === null || item.times_redeemed < item.max_redemptions

const matchesCampaign = (campaign: Campaign, promotion: Promotion): boolean => {
  const { coupon, restrictions } = promotion
  const matchingCode =
    promotion.id === campaign.promotionCodeId &&
    promotion.code.toUpperCase() === campaign.offer.code.toUpperCase() &&
    promotion.active
  const newCustomersOnly =
    promotion.customer === null &&
    restrictions.first_time_transaction &&
    restrictions.minimum_amount === null &&
    restrictions.currency_options?.usd === undefined
  const validCoupon =
    coupon.valid &&
    (coupon.currency === null || coupon.currency === 'usd') &&
    hasRedemptions(coupon)
  return matchingCode && newCustomersOnly && validCoupon && hasRedemptions(promotion)
}

const appliesToPrice = (
  promotion: Promotion,
  period: HolidayPeriod,
  price: CheckoutPrice | null,
) => {
  if (price === null || !isConfiguredCheckoutPrice(price, period)) {
    return false
  }
  const productId = price.product instanceof Object ? price.product.id : price.product
  return promotion.coupon.applies_to?.products.includes(productId) ?? true
}

// Both the preview and Checkout use this validation. Only the preview needs to look up
// multiple prices. Checkout already retrieved the exact price on the server.
export const verifyHolidayOffer = async (
  campaign: Campaign,
  catalog: HolidayCatalog,
  checkout?: { period: HolidayPeriod; price: CheckoutPrice },
): Promise<HolidayOffer | null> => {
  const promotion = await catalog.getPromotion(campaign.promotionCodeId)
  if (!matchesCampaign(campaign, promotion)) {
    return null
  }
  const periods = campaign.offer.eligiblePeriods
  const prices =
    checkout === undefined
      ? await Promise.all(periods.map(async (period) => await catalog.getPrice(period)))
      : periods.map((period) => (period === checkout.period ? checkout.price : null))
  const eligiblePeriods = periods.filter((period, index) =>
    appliesToPrice(promotion, period, prices[index]),
  )
  const end = Math.min(
    Date.parse(campaign.offer.endsAt),
    (promotion.expires_at ?? Infinity) * 1000,
    (promotion.coupon.redeem_by ?? Infinity) * 1000,
  )
  const offer = { ...campaign.offer, eligiblePeriods, endsAt: new Date(end).toISOString() }
  return eligiblePeriods.length > 0 && isOfferActive(offer) ? offer : null
}
