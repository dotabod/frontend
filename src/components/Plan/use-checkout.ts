import type { SubscriptionTier } from '@prisma/client'
import { App } from 'antd'
import { signIn, useSession } from 'next-auth/react'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useEffectEvent, useRef, useState, useTransition } from 'react'

import { useSubscriptionContext } from '@/contexts/subscription-context'
import { isFeatureEnabled } from '@/lib/feature-flags'
import { paidTimeLeft } from '@/lib/paid-time-left'
import { replaceQuery } from '@/lib/replace-query'
import { reportActionError } from '@/lib/report-error'
import { HolidayOfferUnavailableError } from '@/lib/stripe'
import { trackCheckout } from '@/lib/track-checkout'
import { SUBSCRIPTION_TIERS } from '@/utils/subscription'
import type { PricePeriod } from '@/utils/subscription'

import { checkoutAction, checkoutUrl, currentSelection, isNewCardSubscription } from './checkout'
import type { CheckoutAction } from './checkout'
import { providers } from './payment-method-note'
import {
  isMethodEnabled,
  resolvePaymentMethod,
  restoredSelection,
  signInCallback,
} from './resolve-payment-method'
import type { PaymentMethod, Selection } from './resolve-payment-method'
import { useHolidayOffer } from './use-holiday-offer'

type CheckoutState = { status: 'busy' | 'idle' } | { status: 'error'; message: string }

const selectedPeriod = function selectedPeriod(
  current: Selection | null,
  picked: PricePeriod | null,
) {
  return current?.period === 'lifetime' ? current.period : (picked ?? current?.period ?? 'monthly')
}

// Nothing can be bought while one of these applies.
const closedActions = new Set<CheckoutAction>(['lifetime', 'paid-time-left'])

const changeNotice = function changeNotice(current: Selection, selection: Selection): string {
  if (current.method === 'paypal' || selection.method === 'paypal') {
    if (current.method === 'crypto') {
      return 'PayPal starts a separate purchase. Check any outstanding crypto invoices before continuing.'
    }
    return `This starts a separate purchase. Review your existing automatic payments in ${providers[current.method]} to avoid paying twice.`
  }
  if (selection.period === 'lifetime') {
    return 'This is a one-time upgrade. It replaces your current plan after payment. Check your next bill and any pending invoices before continuing.'
  }
  if (selection.method === 'crypto') {
    return 'You’ll get a new invoice to pay manually. Any pending crypto invoice may be canceled when the new one is created. Check your current renewal before paying.'
  }
  return 'Your new subscription will renew automatically. Review your existing crypto invoices before paying by card.'
}

const readPaymentOptions = () => ({
  cryptoEnabled: isFeatureEnabled('enableCryptoPayments'),
  paypalEnabled: isFeatureEnabled('enablePaypalPayments'),
})

const trackSignIn = (tier: SubscriptionTier, { method, period }: Selection) => {
  if (tier === SUBSCRIPTION_TIERS.PRO) {
    trackCheckout('checkout_sign_in', { payment_method: method, plan_period: period })
  }
}

const trackPurchase = (action: CheckoutAction, { method, period }: Selection) => {
  if (action === 'subscribe' || action === 'change') {
    trackCheckout('begin_checkout', { payment_method: method, plan_period: period })
  }
}

// The settings API answers with an empty free plan, not null, for members without one.
const hasNoPlan = (subscription: { status: string | null } | null) =>
  (subscription?.status ?? null) === null

const expectsDiscount = (newCard: boolean, displayed: boolean, returning: boolean) =>
  newCard && (displayed || returning) ? true : undefined

// A repeated parameter stays an array, which restoredSelection rejects.
const readCallback = (searchParams: URLSearchParams) =>
  Object.fromEntries(
    ['plan', 'period', 'crypto', 'paypal', 'holiday'].map((key) => {
      const values = searchParams.getAll(key)
      return [key, values.length > 1 ? values : values[0]]
    }),
  )

// Removes a Twitch callback from the address bar. False means another mount already used it, or the
// browser refused, and opening a provider then could charge someone twice.
const consumeCallback = (tier: SubscriptionTier) => {
  const callback = readCallback(new URLSearchParams(window.location.search))
  if (restoredSelection(callback, tier) === null) {
    return false
  }
  try {
    replaceQuery({ crypto: null, holiday: null, paypal: null, period: null, plan: null })
    return true
  } catch {
    return false
  }
}

export const useCheckout = function useCheckout(
  tier: SubscriptionTier,
  searchParams?: URLSearchParams,
) {
  const router = useRouter()
  const pathname = usePathname()
  const [navigating, startNavigation] = useTransition()
  const { data: session, status } = useSession()
  const { modal } = App.useApp()
  const { subscription, isLoading } = useSubscriptionContext()
  const options = readPaymentOptions()

  // Keep the choice after removing the callback parameters, including on cancellation or failure.
  const callback = searchParams === undefined ? {} : readCallback(searchParams)
  const requested = restoredSelection(callback, tier)
  const [pickedPeriod, setPickedPeriod] = useState<PricePeriod | null>(requested?.period ?? null)
  const [pickedMethod, setPickedMethod] = useState<PaymentMethod | null>(requested?.method ?? null)
  const [state, setState] = useState<CheckoutState>({
    status: requested === null || status === 'unauthenticated' ? 'idle' : 'busy',
  })
  const current = tier === SUBSCRIPTION_TIERS.PRO ? currentSelection(subscription) : null
  const selection = {
    method: resolvePaymentMethod({
      ...options,
      current: current?.method,
      userPicked: pickedMethod,
    }),
    period: selectedPeriod(current, pickedPeriod),
  }

  const paidUntil = paidTimeLeft(subscription)
  const action = checkoutAction(tier, current, selection, paidUntil)
  const closed = closedActions.has(action)
  const loading = status === 'loading' || isLoading
  const busy = state.status === 'busy' || navigating
  const userId = session?.user.id
  const signedIn = userId !== undefined
  const newCard = isNewCardSubscription(action, selection)
  const { offer, clearOffer } = useHolidayOffer({
    enabled: newCard && !loading && hasNoPlan(subscription),
    period: selection.period,
    userId,
  })
  const returningWithOffer = requested !== null && callback.holiday === 'true'
  const expectOffer = expectsDiscount(newCard, Boolean(offer), returningWithOffer)

  const reset = () => {
    setState({ status: 'idle' })
  }

  const redirect = async () => {
    try {
      if (userId === undefined) {
        trackSignIn(tier, selection)
        await signIn('twitch', { callbackUrl: signInCallback(tier, selection, expectOffer) })
        return
      }
      // The public homepage has no billing data. Resolve any existing membership before
      // starting a new purchase, using the same route as the return from Twitch.
      if (pathname === '/' && action === 'subscribe') {
        // The button stays busy until the navigation finishes or another one replaces it.
        startNavigation(() => {
          router.push(signInCallback(tier, selection, expectOffer))
        })
        reset()
        return
      }
      const url = await checkoutUrl(action, selection, userId, expectOffer)
      trackPurchase(action, selection)
      window.location.assign(url)
    } catch (error) {
      let message = 'We couldn’t open checkout. Please try again.'
      if (error instanceof HolidayOfferUnavailableError) {
        clearOffer()
        setState({ message: error.message, status: 'error' })
        return
      }
      reportActionError(`Could not start checkout: ${action}`, error)
      if (!signedIn) {
        message = 'We couldn’t open Twitch sign-in. Please try again.'
      } else if (action === 'pay-invoice') {
        message =
          'We couldn’t open a renewal invoice. Check your billing status before trying again.'
      } else if (action === 'subscribe' && (options.cryptoEnabled || options.paypalEnabled)) {
        message = 'We couldn’t open checkout. Try again or choose another payment method.'
      }
      setState({ message, status: 'error' })
    }
  }

  const proceed = () => {
    if (action === 'change' && current !== null) {
      modal.confirm({
        cancelText: 'Keep current plan',
        content: changeNotice(current, selection),
        okText: `Continue to ${providers[selection.method]}`,
        onCancel: reset,
        onOk: redirect,
        title: `Switch to ${selection.period} Pro?`,
      })
      return
    }
    void redirect()
  }

  const resume = useEffectEvent(() => {
    // Consume a Twitch callback once before opening a provider, even when a dialog is canceled.
    if (!consumeCallback(tier) || closed) {
      reset()
      return
    }
    if (returningWithOffer && !newCard) {
      setState({ message: new HolidayOfferUnavailableError().message, status: 'error' })
      return
    }
    if (requested !== null && !isMethodEnabled(requested.method, options)) {
      // oxlint-disable-next-line react-doctor/no-adjust-state-on-prop-change -- Runs once, after the callback leaves the URL.
      setState({
        message:
          'Your previous payment method is unavailable. Review your choice before continuing.',
        status: 'error',
      })
      return
    }
    proceed()
  })

  const resumed = useRef(false)
  const readyToResume = requested !== null && signedIn && !loading
  useEffect(() => {
    if (!readyToResume || resumed.current) {
      return
    }
    resumed.current = true
    resume()
  }, [readyToResume])

  return {
    action,
    busy,
    closed,
    current,
    error: state.status === 'error' ? state.message : undefined,
    handleMethodChange: (method: PaymentMethod) => {
      setPickedMethod(method)
      reset()
    },
    handlePeriodChange: (period: PricePeriod) => {
      setPickedPeriod(period)
      reset()
    },
    handleSubmit: () => {
      if (loading || busy || closed) {
        return
      }
      setState({ status: 'busy' })
      proceed()
    },
    isNewCardSubscription: newCard,
    loading,
    locale: session?.user.locale,
    offer,
    options,
    paidUntil,
    selection,
    signedIn,
  }
}
