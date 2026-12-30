import type { SubscriptionTier } from '@prisma/client'
import { clsx } from 'clsx'
import { ArrowRight, LoaderCircle } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import type { ReactElement } from 'react'

import { useSubscriptionContext } from '@/contexts/subscription-context'
import { formatDate } from '@/utils/format-date'
import { gracePeriodPrettyDate, SUBSCRIPTION_TIERS } from '@/utils/subscription'
import type { PricePeriod } from '@/utils/subscription'

import { PeriodToggle } from '../Billing/period-toggle'
import ErrorBoundary from '../error-boundary'
import { PlanDescription } from '../plan-description'
import { CryptoInterest } from './crypto-interest'
import { PlanFeatures } from './feature-list'
import { providers } from './payment-method-note'
import PaymentMethodPicker from './payment-method-picker'
import { PriceDisplay } from './price-display'
import { useCheckout } from './use-checkout'

interface PlanProps {
  name: string
  tier: SubscriptionTier
  price: Record<PricePeriod, string>
  description: string
  logo: ReactElement
  features: (string | ReactElement)[]
  hasTrial?: boolean
  searchParams?: URLSearchParams
}

type Checkout = ReturnType<typeof useCheckout>

const buttonLabel = function buttonLabel({
  action,
  selection,
  signedIn,
  busy,
  paidUntil,
}: Checkout) {
  if (action === 'paid-time-left' && paidUntil !== null) {
    return `You have Pro until ${formatDate(paidUntil)}`
  }
  if (action === 'lifetime') {
    return 'You have lifetime access'
  }
  if (busy) {
    return 'Opening…'
  }
  if (action === 'dashboard') {
    return signedIn ? 'Go to dashboard' : 'Get started for free'
  }
  if (!signedIn) {
    return 'Sign in with Twitch'
  }
  if (action === 'manage-card' || action === 'manage-paypal') {
    return `Manage plan in ${providers[selection.method]}`
  }
  if (action === 'pay-invoice') {
    return 'Pay next invoice early'
  }
  if (action === 'change') {
    return selection.period === 'lifetime' ? 'Upgrade to lifetime' : 'Review plan change'
  }
  return `Continue to ${providers[selection.method]}`
}

// After returning from Twitch, the pricing controls can be below the billing overview.
const focusCheckoutError = (element: HTMLDivElement | null) => {
  element?.focus()
}

const CheckoutButton = ({ checkout }: { checkout: Checkout }) => {
  const { action, busy, closed, error, loading, selection, signedIn, handleSubmit } = checkout
  const pro = action !== 'dashboard'
  return (
    <>
      {error !== undefined && (
        <div
          ref={focusCheckoutError}
          role='alert'
          tabIndex={-1}
          className='mt-4 scroll-mt-8 rounded-lg border border-red-800 bg-red-950/40 p-3 text-sm text-red-200'
        >
          {error}{' '}
          <Link
            href={signedIn ? '/dashboard/help' : '/contact'}
            prefetch={false}
            className='font-medium text-red-100! underline underline-offset-2'
          >
            Get help
          </Link>
        </div>
      )}
      <button
        type='button'
        onClick={handleSubmit}
        disabled={loading || busy || closed}
        aria-busy={busy}
        className={clsx(
          'mt-4! flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-3 py-2 text-base font-semibold! text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-200 disabled:cursor-default disabled:opacity-75',
          pro
            ? 'bg-purple-700 enabled:hover:bg-purple-600'
            : 'border border-white/15 bg-white/5 enabled:hover:bg-white/10',
        )}
      >
        {busy && <LoaderCircle size={18} className='motion-safe:animate-spin' aria-hidden />}
        {buttonLabel(checkout)}
        {!busy && !closed && <ArrowRight size={18} className='shrink-0' aria-hidden />}
      </button>
      {!signedIn && pro && (
        <p className='mt-2! mb-0! text-center text-xs leading-5 text-gray-400'>
          After sign-in, review your payment on {providers[selection.method]}.
        </p>
      )}
    </>
  )
}

const ProCheckout = ({
  checkout,
  price,
  hasTrial,
}: {
  checkout: Checkout
  price: PlanProps['price']
  hasTrial: boolean
}) => {
  const { subscription, creditBalance, formattedCreditBalance, inGracePeriod } =
    useSubscriptionContext()
  const { action, busy, selection, options, isNewCardSubscription } = checkout
  if (action === 'lifetime') {
    return (
      <p className='mt-4! mb-0! text-sm text-purple-200'>
        You have lifetime access. No further payment is needed.
      </p>
    )
  }

  let trial: string | undefined
  if (isNewCardSubscription && inGracePeriod) {
    trial = `free access until ${gracePeriodPrettyDate}`
  } else if (isNewCardSubscription && hasTrial && (subscription?.status ?? null) === null) {
    trial = 'a 14-day free trial'
  }

  return (
    <>
      <PeriodToggle
        activePeriod={selection.period}
        onChange={checkout.handlePeriodChange}
        price={price}
        disabled={busy}
      />
      <PaymentMethodPicker
        selection={selection}
        onChange={checkout.handleMethodChange}
        options={options}
        disabled={busy}
        locale={checkout.locale}
      />
      <PlanDescription
        action={action}
        selection={selection}
        price={price[selection.period]}
        credit={creditBalance > 0 ? formattedCreditBalance : undefined}
        trial={trial}
        offer={checkout.offer}
        signedIn={checkout.signedIn}
      />
    </>
  )
}

const Plan = ({
  name,
  tier,
  price,
  description,
  features,
  logo,
  hasTrial = false,
  searchParams,
}: PlanProps) => {
  const checkout = useCheckout(tier, searchParams)
  const { selection, current, options } = checkout
  const pro = tier === SUBSCRIPTION_TIERS.PRO
  const isCurrent =
    checkout.action === 'lifetime' ||
    (current?.period === selection.period && current.method === selection.method)
  const lifetime = pro && selection.period === 'lifetime'

  return (
    <ErrorBoundary>
      <section
        className={clsx(
          'min-w-0 rounded-2xl p-4 ring-1 sm:p-6 lg:p-7',
          pro
            ? 'bg-gray-900 shadow-lg shadow-black/20 ring-purple-500/60'
            : 'bg-gray-900/40 ring-gray-800',
        )}
      >
        <div className='flex flex-wrap items-center justify-between gap-x-3 gap-y-2'>
          <h3 className='m-0! flex flex-wrap items-center gap-2 text-xl font-semibold! tracking-tight text-white'>
            {lifetime ? (
              <Image
                src='https://cdn.betterttv.net/emote/609431bc39b5010444d0cbdc/3x.webp'
                width={24}
                height={24}
                alt=''
                className='rounded-sm'
              />
            ) : (
              logo
            )}
            {name}
            {isCurrent && (
              <span className='rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-300'>
                Your plan
              </span>
            )}
          </h3>
          <PriceDisplay
            price={price[selection.period]}
            period={pro ? selection.period : undefined}
          />
        </div>
        <p className='mt-3! mb-0! text-sm leading-6 text-gray-300'>{description}</p>
        {pro && <ProCheckout checkout={checkout} price={price} hasTrial={hasTrial} />}
        <CheckoutButton checkout={checkout} />
        {pro && !options.cryptoEnabled && checkout.action !== 'lifetime' && (
          <CryptoInterest period={selection.period} />
        )}
        <PlanFeatures features={features} featured={pro} />
      </section>
    </ErrorBoundary>
  )
}

export default Plan
