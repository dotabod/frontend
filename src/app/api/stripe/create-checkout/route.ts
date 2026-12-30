import { Prisma } from '@prisma/client'
import type { Session } from 'next-auth'
import type { NextRequest } from 'next/server'
import { Stripe } from 'stripe'
import { z } from 'zod'

import { getServerSession } from '@/lib/api/get-server-session'
import { readBody } from '@/lib/api/request'
import prisma from '@/lib/db'
import { featureFlags } from '@/lib/feature-flags'
import { createAndStoreCryptoInvoice } from '@/lib/nowpayments-checkout'
import { paidTimeLeft } from '@/lib/paid-time-left'
import { reportError } from '@/lib/report-error'
import { getSubscription } from '@/lib/server/get-subscription'
import { stripe } from '@/lib/stripe-server'
import { getCheckoutPricePeriod } from '@/lib/stripe/checkout-prices'
import type { CheckoutPricePeriod } from '@/lib/stripe/checkout-prices'
import { isConfiguredCheckoutPrice } from '@/lib/stripe/holiday-campaign'
import { HOLIDAY_OFFER_UNAVAILABLE } from '@/lib/stripe/holiday-offer'
import { createCardCheckout, holidayBilling } from '@/lib/stripe/holiday-offer-service'
import type { CustomerMatch } from '@/lib/stripe/holiday-offer-service'
import { LIVE_SUBSCRIPTION_CODE, isLiveStripeSubscription } from '@/lib/stripe/live-subscription'
import { GRACE_PERIOD_END, isInGracePeriod } from '@/utils/subscription'

// The client can ask to stop if a displayed offer disappeared. Only the server
// chooses the actual promotion, customer, price and trial.
const checkoutRequest = z.object({
  expectHolidayOffer: z.boolean().optional(),
  paymentMethod: z.enum(['card', 'stripe', 'crypto']).optional(),
  priceId: z.string().min(1),
})

const renewalMetadata = z.object({ renewalInvoiceId: z.string().min(1) })

// A second card subscription next to a live one gets billed twice. Lifetime upgrades and crypto
// Invoices replace the old plan on purpose, so only a new recurring card checkout is stopped.
const wouldDoubleBill = async function wouldDoubleBill(params: {
  isCryptoPayment: boolean
  isRecurring: boolean
  userId: string
}): Promise<boolean> {
  if (!params.isRecurring || params.isCryptoPayment) {
    return false
  }

  const storedSubscriptions = await prisma.subscription.findMany({
    select: { status: true, stripeSubscriptionId: true },
    where: { stripeSubscriptionId: { not: null }, userId: params.userId },
  })
  return storedSubscriptions.some(isLiveStripeSubscription)
}

// Lifetime needs no waiting: it has no renewal and makes the remaining days irrelevant.
const hasPaidTimeLeft = async function hasPaidTimeLeft(userId: string): Promise<boolean> {
  const plans = await prisma.subscription.findMany({
    select: {
      cancelAtPeriodEnd: true,
      currentPeriodEnd: true,
      status: true,
      stripeSubscriptionId: true,
    },
    where: { stripeSubscriptionId: { startsWith: 'paypal_' }, userId },
  })
  return plans.some((plan) => paidTimeLeft(plan) !== null)
}

const createStripeCustomer = async function createStripeCustomer(user: Session['user']) {
  return await stripe.customers.create({
    email: user.email ?? undefined,
    metadata: {
      email: user.email ?? '',
      image: user.image ?? '',
      locale: user.locale ?? '',
      name: user.name ?? '',
      twitchId: user.twitchId ?? '',
      userId: user.id,
    },
  })
}

const ensureCustomer = async function ensureCustomer(
  user: Session['user'],
  subscription: { stripeCustomerId: string | null } | null,
) {
  let customerId = subscription?.stripeCustomerId ?? ''
  let customerMatch: CustomerMatch | null = null
  if (customerId) {
    try {
      await stripe.customers.retrieve(customerId)
    } catch (error) {
      if (error instanceof Stripe.errors.StripeError && error.code === 'resource_missing') {
        console.warn('Stored Stripe customer no longer exists')
      } else {
        reportError('Stripe customer lookup failed', error)
      }
      customerId = ''
    }
  }

  if (!customerId) {
    const email = user.email ?? ''
    if (email.trim()) {
      customerMatch = await holidayBilling.findCustomers(email)
      customerId = customerMatch.data[0]?.id ?? ''
    }

    if (!customerId) {
      const newCustomer = await createStripeCustomer(user)
      customerId = newCustomer.id
    }

    if (subscription?.stripeCustomerId === null) {
      await prisma.subscription.updateMany({
        data: { stripeCustomerId: customerId, updatedAt: new Date() },
        where: { stripeCustomerId: null, userId: user.id },
      })
    }
  }

  if (!customerId) {
    throw new Error('Unable to establish customer ID')
  }

  return { customerId, customerMatch, hasSubscriptionHistory: subscription !== null }
}

const getCheckoutAccount = async (user: Session['user']) => {
  // Release the single pool connection before Stripe lookups or customer creation.
  const { latest, subscriptionData } = await prisma.$transaction(
    async (tx) => {
      // Any row, including canceled plans, gifts and other providers, counts as history.
      const [history, current] = await Promise.all([
        tx.subscription.findFirst({
          orderBy: { createdAt: 'desc' },
          select: { stripeCustomerId: true },
          where: { userId: user.id },
        }),
        getSubscription(user.id, tx),
      ])
      return { latest: history, subscriptionData: current }
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 15_000 },
  )
  const customer = await ensureCustomer(user, latest)
  return { ...customer, subscriptionData }
}

type CheckoutAccount = Awaited<ReturnType<typeof getCheckoutAccount>>

interface CheckoutSessionParams extends CheckoutAccount {
  user: Session['user']
  price: Stripe.Price
  priceId: string
  pricePeriod: CheckoutPricePeriod
}

const checkoutMetadata = (params: CheckoutSessionParams) => {
  const { user, subscriptionData, pricePeriod } = params
  const previousSubscriptionId = subscriptionData?.stripeSubscriptionId ?? ''
  return {
    email: user.email ?? '',
    image: user.image ?? '',
    isNewSubscription: String(pricePeriod !== 'lifetime' && !previousSubscriptionId),
    isUpgradeToLifetime: String(pricePeriod === 'lifetime' && Boolean(previousSubscriptionId)),
    locale: user.locale ?? '',
    name: user.name ?? '',
    previousSubscriptionId,
    twitchId: user.twitchId ?? '',
    userId: user.id,
  }
}

const cancelPendingCryptoInvoice = async (customerId: string, userId: string) => {
  try {
    const existingSubscription = await prisma.subscription.findFirst({
      select: { metadata: true },
      where: { NOT: { status: 'CANCELED' }, stripeCustomerId: customerId, userId },
    })
    const metadata = renewalMetadata.safeParse(existingSubscription?.metadata)
    if (!metadata.success) {
      return
    }
    const { renewalInvoiceId } = metadata.data
    try {
      await stripe.invoices.voidInvoice(renewalInvoiceId)
    } catch {
      const invoice = await stripe.invoices.retrieve(renewalInvoiceId)
      if (invoice.status === 'open') {
        await stripe.invoices.markUncollectible(renewalInvoiceId)
      }
    }
  } catch (error) {
    reportError('Error canceling pending invoices', error)
  }
}

const createCryptoInvoice = async function createCryptoInvoice(
  params: CheckoutSessionParams,
): Promise<string> {
  const { customerId, price, priceId, pricePeriod, subscriptionData, user } = params
  const userId = user.id
  if ((subscriptionData?.stripePriceId ?? '') !== '') {
    await cancelPendingCryptoInvoice(customerId, userId)
  }

  if (price.unit_amount === null || price.unit_amount <= 0) {
    throw new Error('Price has no unit amount')
  }

  const dueDate = new Date()
  dueDate.setDate(dueDate.getDate() + 7)

  const invoiceParams: Stripe.InvoiceCreateParams = {
    collection_method: 'send_invoice',
    customer: customerId,
    due_date: Math.floor(dueDate.getTime() / 1000),
    metadata: {
      ...checkoutMetadata(params),
      isCryptoPayment: 'true',
      paymentProvider: 'nowpayments',
      pricePeriod,
      stripePriceId: priceId,
    },
    payment_settings: {
      payment_method_types: [],
    },
  }

  const stripeInvoice = await stripe.invoices.create(invoiceParams)
  if (stripeInvoice.id === undefined || stripeInvoice.id === '') {
    throw new Error('Stripe invoice creation failed')
  }

  await stripe.invoiceItems.create({
    customer: customerId,
    invoice: stripeInvoice.id,
    price_data: {
      currency: price.currency,
      product: price.product instanceof Object ? price.product.id : price.product,
      unit_amount: price.unit_amount,
    },
  })

  const finalized = await stripe.invoices.finalizeInvoice(stripeInvoice.id, {
    auto_advance: false,
  })

  const { url, nowPaymentsId } = await createAndStoreCryptoInvoice({
    metadata: { pricePeriod, stripePriceId: priceId },
    orderDescription: `Dotabod ${pricePeriod} subscription`,
    stripeInvoice: finalized,
    userId,
  })

  await stripe.invoices.update(stripeInvoice.id, {
    metadata: {
      ...invoiceParams.metadata,
      nowpayments_invoice_id: nowPaymentsId,
      nowpayments_invoice_url: url,
    },
  })

  return url
}

const isEligibleForTrial = async (account: CheckoutAccount, isRecurring: boolean) => {
  if (!isRecurring || account.hasSubscriptionHistory) {
    return false
  }
  try {
    return !(await holidayBilling.hasStripeSubscription(account.customerId))
  } catch (error) {
    reportError('Unable to check trial eligibility', error)
    return false
  }
}

const getTrialDays = (isTrialEligible: boolean) => {
  if (isInGracePeriod()) {
    return Math.ceil((GRACE_PERIOD_END.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
  }
  return isTrialEligible ? 14 : 0
}

const createCheckoutSession = async (
  params: CheckoutSessionParams,
  request: z.infer<typeof checkoutRequest>,
  referer?: string,
) => {
  const { customerId, price, priceId, pricePeriod, user } = params
  const isRecurring = price.type === 'recurring'
  const isTrialEligible = await isEligibleForTrial(params, isRecurring)
  const trialDays = getTrialDays(isTrialEligible)
  const configuredUrl = process.env.NEXTAUTH_URL ?? ''
  const baseUrl = configuredUrl || 'https://dotabod.com'
  const successUrl = `${baseUrl}/dashboard?paid=true&crypto=false&trial=${isRecurring && trialDays > 0}&trialDays=${trialDays}`
  const cancelUrl =
    referer?.includes('/dashboard') === true
      ? `${baseUrl}/dashboard/billing?paid=false`
      : `${baseUrl}/?paid=false`

  const subscription: Stripe.Checkout.SessionCreateParams.SubscriptionData = {
    trial_settings: { end_behavior: { missing_payment_method: 'cancel' } },
  }
  if (trialDays > 0) {
    subscription.trial_period_days = trialDays
  }

  return await createCardCheckout(
    {
      cancel_url: cancelUrl,
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      metadata: { ...checkoutMetadata(params), isCryptoPayment: 'false', isGift: 'false' },
      mode: isRecurring ? 'subscription' : 'payment',
      subscription_data: isRecurring ? subscription : undefined,
      success_url: successUrl,
    },
    {
      customerMatch: params.customerMatch,
      expectHolidayOffer: request.expectHolidayOffer,
      isNewSubscriber: isTrialEligible && params.subscriptionData === null && !isInGracePeriod(),
      paymentMethod: request.paymentMethod,
      period: pricePeriod,
      price,
      userId: user.id,
    },
    holidayBilling,
    async (options) => await stripe.checkout.sessions.create(options),
  )
}

const offerUnavailable = (): Response =>
  Response.json(
    {
      code: HOLIDAY_OFFER_UNAVAILABLE,
      error: 'The holiday offer is no longer available. Review your plan before continuing.',
    },
    { status: 409 },
  )

export const POST = async (request: NextRequest): Promise<Response> => {
  const { body, error: bodyError } = await readBody(request)
  if (bodyError) {
    return bodyError
  }

  try {
    const session = await getServerSession(request)
    if (!session?.user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (session.user.isImpersonating) {
      return Response.json({ error: 'Unauthorized: Impersonation not allowed' }, { status: 403 })
    }

    const checkout = checkoutRequest.safeParse(body)
    if (!checkout.success) {
      return Response.json({ error: 'Price ID is required' }, { status: 400 })
    }

    const { priceId, paymentMethod } = checkout.data
    const isCryptoPayment = paymentMethod === 'crypto'
    if (isCryptoPayment && !featureFlags.enableCryptoPayments) {
      return Response.json({ error: 'Crypto payments are currently unavailable' }, { status: 400 })
    }
    const pricePeriod = getCheckoutPricePeriod(priceId)
    if (!pricePeriod) {
      return Response.json({ error: 'Price is not available for checkout' }, { status: 400 })
    }

    // Verify price and determine purchase type
    const price = await stripe.prices.retrieve(priceId)
    if (!isConfiguredCheckoutPrice(price, pricePeriod)) {
      return Response.json({ error: 'Price is not available for checkout' }, { status: 400 })
    }

    const isRecurring = price.type === 'recurring'
    if (isCryptoPayment && checkout.data.expectHolidayOffer === true) {
      return offerUnavailable()
    }

    if (await wouldDoubleBill({ isCryptoPayment, isRecurring, userId: session.user.id })) {
      return Response.json(
        {
          code: LIVE_SUBSCRIPTION_CODE,
          error: 'You already have a Dotabod subscription',
          guidance: 'Update your payment method in billing instead of starting a second plan.',
        },
        { status: 409 },
      )
    }

    if (isRecurring && (await hasPaidTimeLeft(session.user.id))) {
      return Response.json(
        {
          code: LIVE_SUBSCRIPTION_CODE,
          error: 'Your canceled PayPal plan still has paid time left',
          guidance: 'You can subscribe again when it ends.',
        },
        { status: 409 },
      )
    }

    // Production runs with connection_limit=1. Check Stripe history, validate offers
    // and create sessions or crypto invoices after the transaction closes.
    const account = await getCheckoutAccount(session.user)
    const params = { ...account, price, priceId, pricePeriod, user: session.user }
    const checkoutUrl = isCryptoPayment
      ? await createCryptoInvoice(params)
      : await createCheckoutSession(
          params,
          checkout.data,
          request.headers.get('referer') ?? undefined,
        )

    if (checkoutUrl === null) {
      return offerUnavailable()
    }
    return Response.json({ url: checkoutUrl })
  } catch (error) {
    reportError('Checkout creation failed', error)
    return Response.json({ error: 'Failed to create checkout session' }, { status: 500 })
  }
}
