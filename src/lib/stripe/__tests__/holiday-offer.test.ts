import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { apiRequest } from '@/__tests__/app/api/api-fixtures'
import { configureCheckout } from '@/__tests__/app/api/stripe/checkout-fixture'
import prisma from '@/lib/db'
import { stripe } from '@/lib/stripe-server'

import { getHolidayCampaign } from '../holiday-campaign'
import type { CheckoutPrice } from '../holiday-campaign'
import { holidayOfferResponseSchema } from '../holiday-offer'
import { createCardCheckout, createHolidayPreview, holidayBilling } from '../holiday-offer-service'
import type { CustomerMatch } from '../holiday-offer-service'

const { apiSession, getServerSession, subscriptionLookup } =
  await import('@/__tests__/app/api/session-fixture')
const offerRoute = await import('@/app/api/stripe/holiday-offer/route')
const { POST: startCheckout } = await import('@/app/api/stripe/create-checkout/route')
const getOffer = async () => await offerRoute.GET(apiRequest('/api/stripe/holiday-offer'))

type Billing = Parameters<typeof createHolidayPreview>[0]
type Promotion = Awaited<ReturnType<Billing['getPromotion']>>
type Checkout = Parameters<typeof createCardCheckout>

const startsAt = '2026-12-20T00:00:00.000Z'
const endsAt = '2027-01-01T00:00:00.000Z'
const code = 'WINTER26'
const promotionId = 'promo_TestWinter26'
const label = 'Winter welcome'
const viewer = { email: 'member@example.test', id: 'member', isImpersonating: false }
const customer = { balance: 0, id: 'cus_member', metadata: { userId: viewer.id } }
const customerMatch = { data: [customer], has_more: false }
const url = 'https://checkout.stripe.com/test'
const monthly: CheckoutPrice = {
  active: true,
  currency: 'usd',
  product: 'prod_monthly',
  recurring: { interval: 'month', interval_count: 1 },
  type: 'recurring',
}
const annual: CheckoutPrice = {
  ...monthly,
  product: 'prod_annual',
  recurring: { interval: 'year', interval_count: 1 },
}
const promotion: Promotion = {
  active: true,
  code,
  coupon: {
    currency: null,
    max_redemptions: null,
    redeem_by: null,
    times_redeemed: 0,
    valid: true,
  },
  customer: null,
  expires_at: null,
  id: promotionId,
  max_redemptions: 10,
  restrictions: {
    first_time_transaction: true,
    minimum_amount: null,
    minimum_amount_currency: null,
  },
  times_redeemed: 2,
}

const params: Checkout[0] = {
  customer: customer.id,
  line_items: [{ price: 'price_monthly', quantity: 1 }],
  mode: 'subscription',
  subscription_data: { trial_period_days: 14 },
}

const annualParams = { ...params, line_items: [{ price: 'price_annual', quantity: 1 }] }

const setup = () => {
  const billing = {
    findCustomers: vi.fn<Billing['findCustomers']>().mockResolvedValue(customerMatch),
    getPrice: vi.fn<Billing['getPrice']>(
      async (period) => await Promise.resolve(period === 'monthly' ? monthly : annual),
    ),
    getPromotion: vi.fn<Billing['getPromotion']>().mockResolvedValue(promotion),
    hasLocalSubscription: vi.fn<Billing['hasLocalSubscription']>().mockResolvedValue(false),
    hasPaymentHistory: vi.fn<Billing['hasPaymentHistory']>().mockResolvedValue(false),
    hasStripeSubscription: vi.fn<Billing['hasStripeSubscription']>().mockResolvedValue(false),
  }
  const create = vi.fn<Checkout[3]>().mockResolvedValue({
    discounts: [{ coupon: null, promotion_code: promotionId }],
    url,
  })
  const checkout = async (changes: Partial<Checkout[1]> = {}) =>
    await createCardCheckout(
      changes.period === 'annual' ? annualParams : params,
      {
        customerMatch,
        isNewSubscriber: true,
        period: 'monthly',
        price: monthly,
        userId: viewer.id,
        ...changes,
      },
      billing,
      create,
    )
  const preview = createHolidayPreview(billing)
  const anonymous = vi.fn<Parameters<typeof preview>[0]>().mockResolvedValue(null)
  const signedIn = vi.fn<Parameters<typeof preview>[0]>().mockResolvedValue(viewer)
  return { anonymous, billing, checkout, create, preview, signedIn }
}

describe('Stripe holiday offers', () => {
  beforeEach(() => {
    configureCheckout()
    vi.useFakeTimers({ now: Date.parse(startsAt) })
    vi.stubEnv('STRIPE_HOLIDAY_PROMOTION_CODE_ID', promotionId)
    vi.stubEnv('STRIPE_HOLIDAY_CODE', code)
    vi.stubEnv('STRIPE_HOLIDAY_LABEL', label)
    vi.stubEnv('STRIPE_HOLIDAY_STARTS_AT', startsAt)
    vi.stubEnv('STRIPE_HOLIDAY_ENDS_AT', endsAt)
    vi.stubEnv('STRIPE_HOLIDAY_PERIODS', 'monthly,annual')
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })

  it('reads the coupon where our pinned Stripe version puts it', async () => {
    const promotionCodes: { retrieve: (id: string) => Promise<Partial<Promotion>> } =
      stripe.promotionCodes
    const retrieve = vi.spyOn(promotionCodes, 'retrieve').mockResolvedValue(promotion)

    await expect(holidayBilling.getPromotion(promotionId)).resolves.toMatchObject({
      coupon: { valid: true },
      id: promotionId,
    })

    // Later API versions nest it, which must fail loudly instead of offering a bad discount.
    const { coupon: _coupon, ...nested } = promotion
    retrieve.mockResolvedValue(nested)
    await expect(holidayBilling.getPromotion(promotionId)).rejects.toThrow('coupon')
    retrieve.mockRestore()
  })

  describe('API requests', () => {
    const prices: { retrieve: (id: string) => Promise<CheckoutPrice> } = stripe.prices
    const sessions: { create: Checkout[3] } = stripe.checkout.sessions
    const plans: { findFirst: () => Promise<null | { stripeCustomerId: string | null }> } =
      prisma.subscription
    const create = vi.spyOn(sessions, 'create')
    const getPromotion = vi.spyOn(holidayBilling, 'getPromotion')
    const transaction = vi.spyOn(prisma, '$transaction')

    beforeEach(() => {
      vi.stubEnv('STRIPE_HOLIDAY_PERIODS', 'monthly')
      getServerSession.mockResolvedValue(apiSession(viewer))
      getPromotion.mockResolvedValue(promotion)
      transaction.mockImplementation(async (operation) => await operation(prisma))
      vi.spyOn(plans, 'findFirst').mockResolvedValue(null)
      vi.spyOn(prisma.subscription, 'findMany').mockResolvedValue([])
      vi.spyOn(prisma.subscription, 'updateMany').mockResolvedValue({ count: 0 })
      vi.spyOn(subscriptionLookup, 'getSubscription').mockResolvedValue(null)
      vi.spyOn(holidayBilling, 'findCustomers').mockResolvedValue(customerMatch)
      vi.spyOn(holidayBilling, 'hasStripeSubscription').mockResolvedValue(false)
      vi.spyOn(holidayBilling, 'hasPaymentHistory').mockResolvedValue(false)
      vi.spyOn(prices, 'retrieve').mockResolvedValue(monthly)
      create.mockResolvedValue({ discounts: [{ coupon: null, promotion_code: promotionId }], url })
    })

    it('returns a private read-only response to signed-out visitors', async () => {
      getServerSession.mockResolvedValue(null)
      const res = await getOffer()
      expect(res.status).toBe(200)
      expect(res.headers.get('Cache-Control')).toBe('private, no-store')
      await expect(res.json()).resolves.toStrictEqual({
        offer: { code, eligiblePeriods: ['monthly'], endsAt, label, provider: 'stripe', startsAt },
      })
      expect(transaction).not.toHaveBeenCalled()
      expect(create).not.toHaveBeenCalled()
    })

    it.each(['DELETE', 'HEAD', 'OPTIONS', 'PATCH', 'POST', 'PUT'] as const)(
      'refuses %s to the offer endpoint before resolving the session',
      (method) => {
        const res = offerRoute[method]()
        expect(res.status).toBe(405)
        expect(res.headers.get('Allow')).toBe('GET')
        expect(getServerSession).not.toHaveBeenCalled()
      },
    )

    it('never treats an authentication lookup failure as an anonymous preview', async () => {
      getServerSession.mockRejectedValue(new Error('session unavailable'))
      const res = await getOffer()
      await expect(res.json()).resolves.toStrictEqual({ offer: null })
      expect(getPromotion).not.toHaveBeenCalled()
    })

    it('rechecks the displayed offer and ignores client identity, amounts and discount IDs', async () => {
      const preview = await getOffer()
      await expect(preview.json()).resolves.toMatchObject({ offer: { code } })
      const request = apiRequest('/api/stripe/create-checkout', {
        body: {
          amount: 1,
          discounts: [{ coupon: 'untrusted' }],
          expectHolidayOffer: true,
          priceId: 'price_mo',
          promotion_code: 'promo_untrusted',
          userId: 'other',
        },
        method: 'POST',
      })
      const res = await startCheckout(request)
      await expect(res.json()).resolves.toStrictEqual({ url })
      expect(getPromotion).toHaveBeenCalledTimes(2)
      const [[session]] = create.mock.calls
      expect(session).toMatchObject({
        customer: customer.id,
        discounts: [{ promotion_code: promotionId }],
        line_items: [{ price: 'price_mo', quantity: 1 }],
        metadata: { userId: viewer.id },
        subscription_data: { trial_period_days: 14 },
      })
      expect(session).not.toHaveProperty('allow_promotion_codes')
    })

    it('returns an actionable conflict with no redirect when a redemption fails', async () => {
      create.mockRejectedValue(new Error('redemption limit reached'))
      const request = apiRequest('/api/stripe/create-checkout', {
        body: { expectHolidayOffer: true, priceId: 'price_mo' },
        method: 'POST',
      })
      const res = await startCheckout(request)
      expect(res.status).toBe(409)
      const conflict: unknown = await res.json()
      expect(conflict).toMatchObject({ code: 'HOLIDAY_OFFER_UNAVAILABLE' })
      expect(conflict).not.toHaveProperty('url')
      expect(create).toHaveBeenCalledOnce()
    })
  })

  describe(getHolidayCampaign, () => {
    it('starts at the configured UTC instant and stops at the exclusive end', () => {
      vi.setSystemTime(Date.parse(startsAt) - 1)
      expect(getHolidayCampaign()).toBeNull()
      vi.setSystemTime(Date.parse(startsAt))
      expect(getHolidayCampaign()?.offer.code).toBe(code)
      vi.setSystemTime(Date.parse(endsAt))
      expect(getHolidayCampaign()).toBeNull()
    })

    it.each([
      ['PROMOTION_CODE_ID', undefined],
      ['PROMOTION_CODE_ID', 'coupon_wrong'],
      ['CODE', 'invalid code'],
      ['LABEL', '  '],
      ['LABEL', '<script>'],
      ['STARTS_AT', '2026-02-30T00:00:00Z'],
      ['STARTS_AT', '2026-12-19T00:00:00-05:00'],
      ['ENDS_AT', '2027-01-01'],
      ['ENDS_AT', startsAt],
      ['PERIODS', 'annual,lifetime'],
      ['PERIODS', 'monthly,monthly'],
      ['PERIODS', ''],
    ])('disables an invalid %s setting (%s) before any lookups', async (name, value) => {
      vi.stubEnv(`STRIPE_HOLIDAY_${name}`, value)
      const { preview, signedIn, billing, checkout, create } = setup()
      await expect(preview(signedIn)).resolves.toBeNull()
      expect(signedIn).not.toHaveBeenCalled()
      await checkout()
      expect(create).toHaveBeenCalledExactlyOnceWith({ ...params, allow_promotion_codes: true })
      expect(billing.getPromotion).not.toHaveBeenCalled()
      expect(billing.hasPaymentHistory).not.toHaveBeenCalled()
    })
  })

  describe(createHolidayPreview, () => {
    it('caches only a sanitized public preview and skips account lookups', async () => {
      const { anonymous, billing, preview } = setup()
      const expected = {
        offer: {
          code,
          eligiblePeriods: ['monthly', 'annual'],
          endsAt,
          label,
          provider: 'stripe',
          startsAt,
        },
      }
      const response = { offer: await preview(anonymous) }
      expect(response).toStrictEqual(expected)
      expect(holidayOfferResponseSchema.parse(response)).toStrictEqual(expected)
      await expect(preview(anonymous)).resolves.toStrictEqual(expected.offer)
      expect(billing.getPromotion).toHaveBeenCalledExactlyOnceWith(promotionId)
      expect(billing.hasLocalSubscription).not.toHaveBeenCalled()
    })

    it('bypasses the cached preview for returning members and disabled campaigns', async () => {
      const { anonymous, billing, preview, signedIn } = setup()
      await expect(preview(anonymous)).resolves.toMatchObject({ code })
      billing.hasLocalSubscription.mockResolvedValue(true)
      await expect(preview(signedIn)).resolves.toBeNull()
      expect(billing.hasLocalSubscription).toHaveBeenCalledWith(viewer.id)
      expect(billing.findCustomers).not.toHaveBeenCalled()
      vi.stubEnv('STRIPE_HOLIDAY_PROMOTION_CODE_ID', '')
      await expect(preview(anonymous)).resolves.toBeNull()
    })

    it('refreshes public data within a minute and honors an earlier Stripe cutoff', async () => {
      const { anonymous, billing, preview } = setup()
      const expires = Date.parse(startsAt) + 30_000
      billing.getPromotion.mockResolvedValue({ ...promotion, expires_at: expires / 1000 })
      await expect(preview(anonymous)).resolves.toMatchObject({
        endsAt: new Date(expires).toISOString(),
      })
      vi.setSystemTime(expires)
      await expect(preview(anonymous)).resolves.toBeNull()
      expect(billing.getPromotion).toHaveBeenCalledTimes(2)
      vi.advanceTimersByTime(60_000)
      await preview(anonymous)
      expect(billing.getPromotion).toHaveBeenCalledTimes(3)
    })

    it('restricts both surfaces to eligible products and valid configured prices', async () => {
      const { billing, checkout, create, preview, signedIn } = setup()
      billing.getPromotion.mockResolvedValue({
        ...promotion,
        coupon: { ...promotion.coupon, applies_to: { products: ['prod_annual'] } },
      })
      await expect(preview(signedIn)).resolves.toMatchObject({ eligiblePeriods: ['annual'] })
      await expect(checkout({ expectHolidayOffer: true })).resolves.toBeNull()
      await expect(
        checkout({
          expectHolidayOffer: true,
          period: 'annual',
          price: { ...annual, active: false },
        }),
      ).resolves.toBeNull()
      await checkout({ period: 'annual', price: annual })
      expect(create).toHaveBeenCalledExactlyOnceWith({
        ...annualParams,
        discounts: [{ promotion_code: promotionId }],
      })
    })

    it.each([
      { ...viewer, isImpersonating: true },
      { ...viewer, email: null },
    ])('skips billing lookups for an unverified viewer', async (user) => {
      const { signedIn, preview, billing } = setup()
      signedIn.mockResolvedValue(user)
      await expect(preview(signedIn)).resolves.toBeNull()
      expect(billing.findCustomers).not.toHaveBeenCalled()
    })

    it('checks Stripe subscriptions and payment history on every signed-in request', async () => {
      const { billing, checkout, preview, signedIn } = setup()
      await expect(preview(signedIn)).resolves.toMatchObject({ code })
      billing.hasStripeSubscription.mockResolvedValueOnce(true)
      await expect(preview(signedIn)).resolves.toBeNull()
      billing.hasPaymentHistory.mockResolvedValue(true)
      await expect(preview(signedIn)).resolves.toBeNull()
      await expect(checkout({ expectHolidayOffer: true })).resolves.toBeNull()
      expect(billing.hasPaymentHistory).toHaveBeenCalledWith(customer.id)
    })

    it.each<CustomerMatch>([
      { ...customerMatch, has_more: true },
      { data: [{ ...customer, balance: -1000 }], has_more: false },
      { data: [{ ...customer, metadata: { userId: 'other' } }], has_more: false },
    ])('excludes ambiguous, credited and mismatched accounts from both surfaces', async (match) => {
      const { billing, checkout, preview, signedIn } = setup()
      billing.findCustomers.mockResolvedValue(match)
      await expect(preview(signedIn)).resolves.toBeNull()
      await expect(checkout({ customerMatch: match, expectHolidayOffer: true })).resolves.toBeNull()
      expect(billing.getPromotion).not.toHaveBeenCalled()
    })
  })

  describe(createCardCheckout, () => {
    it('applies only the server promotion to a first subscription and preserves the trial', async () => {
      const { billing, checkout, create, preview, signedIn } = setup()
      const firstVisit = { data: [], has_more: false }
      billing.findCustomers.mockResolvedValue(firstVisit)
      await expect(preview(signedIn)).resolves.toMatchObject({ code })
      await expect(checkout({ customerMatch: firstVisit })).resolves.toBe(url)
      expect(billing.getPromotion).toHaveBeenCalledTimes(2)
      expect(billing.hasPaymentHistory).not.toHaveBeenCalled()
      expect(create).toHaveBeenCalledExactlyOnceWith({
        ...params,
        discounts: [{ promotion_code: promotionId }],
      })
    })

    it.each<Partial<Checkout[1]>>([
      { isNewSubscriber: false },
      { paymentMethod: 'paypal' },
      { paymentMethod: 'crypto' },
      { period: 'lifetime' },
      { customerMatch: null },
    ])('does not apply a holiday discount to unsupported purchases', async (input) => {
      const { billing, checkout, create } = setup()
      await expect(checkout(input)).resolves.toBe(url)
      expect(create).toHaveBeenCalledExactlyOnceWith({ ...params, allow_promotion_codes: true })
      expect(billing.getPromotion).not.toHaveBeenCalled()
    })

    it('keeps manual codes on a period the operator excluded', async () => {
      vi.stubEnv('STRIPE_HOLIDAY_PERIODS', 'annual')
      const { checkout, create } = setup()
      await expect(checkout()).resolves.toBe(url)
      expect(create).toHaveBeenCalledExactlyOnceWith({ ...params, allow_promotion_codes: true })
    })

    it.each<Partial<Promotion>>([
      { active: false },
      { code: 'OTHER' },
      { customer: 'cus_other' },
      { times_redeemed: 10 },
      { expires_at: Date.parse(startsAt) / 1000 },
      { restrictions: { ...promotion.restrictions, first_time_transaction: false } },
      { restrictions: { ...promotion.restrictions, minimum_amount: 5000 } },
      { coupon: { ...promotion.coupon, valid: false } },
      { coupon: { ...promotion.coupon, max_redemptions: 1, times_redeemed: 1 } },
      { coupon: { ...promotion.coupon, currency: 'eur' } },
      { coupon: { ...promotion.coupon, redeem_by: Date.parse(startsAt) / 1000 } },
    ])(
      'hides unavailable promotions and stops an expected discount from disappearing',
      async (change) => {
        const { anonymous, billing, checkout, create, preview } = setup()
        billing.getPromotion.mockResolvedValue({ ...promotion, ...change })
        await expect(preview(anonymous)).resolves.toBeNull()
        await expect(checkout({ expectHolidayOffer: true })).resolves.toBeNull()
        expect(create).not.toHaveBeenCalled()
      },
    )

    it('stops when an expected offer expires or Stripe cannot check it', async () => {
      const { billing, checkout, create } = setup()
      billing.getPromotion.mockRejectedValue(new Error('offline'))
      await expect(checkout({ expectHolidayOffer: true })).resolves.toBeNull()
      vi.setSystemTime(Date.parse(endsAt))
      await expect(checkout({ expectHolidayOffer: true })).resolves.toBeNull()
      expect(billing.getPromotion).toHaveBeenCalledOnce()
      expect(create).not.toHaveBeenCalled()
    })

    it('never retries a rejected promotion at full price', async () => {
      const { checkout, create } = setup()
      create.mockRejectedValue(new Error('redemption limit reached'))
      await expect(checkout()).resolves.toBeNull()
      expect(create).toHaveBeenCalledExactlyOnceWith({
        ...params,
        discounts: [{ promotion_code: promotionId }],
      })
    })

    it('withholds any URL with an absent or different discount', async () => {
      const { checkout, create } = setup()
      create.mockResolvedValueOnce({ discounts: null, url })
      create.mockResolvedValueOnce({
        discounts: [{ coupon: null, promotion_code: 'promo_other' }],
        url,
      })
      await expect(checkout()).resolves.toBeNull()
      await expect(checkout()).resolves.toBeNull()
      expect(create).toHaveBeenCalledTimes(2)
    })
  })
})
