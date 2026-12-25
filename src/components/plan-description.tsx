import type { HolidayOffer } from '@/lib/stripe/holiday-offer'

import type { CheckoutAction } from './Plan/checkout'
import { noteFor, providers } from './Plan/payment-method-note'
import type { Selection } from './Plan/resolve-payment-method'

interface PlanDescriptionProps {
  action: CheckoutAction
  selection: Selection
  price: string
  credit?: string
  trial?: string
  offer?: HolidayOffer | null
  signedIn: boolean
}

const PaymentTerms = ({ action, selection, price, credit, trial, offer }: PlanDescriptionProps) => {
  const { method, period } = selection
  if (action === 'manage-card') {
    return <>Review your current subscription, payment method and next bill in Stripe.</>
  }
  if (action === 'manage-paypal') {
    return <>Update your payment method or cancel renewal in PayPal’s automatic payments.</>
  }
  if (action === 'paid-time-left') {
    return (
      <>
        You canceled this PayPal plan. You can subscribe again when your paid time ends, or upgrade
        to lifetime now.
      </>
    )
  }
  if (action === 'pay-invoice') {
    return <>Review your next invoice in NOWPayments. Pay it manually to renew early.</>
  }

  const hasCredit = credit !== undefined && method !== 'paypal'
  let amountLabel = hasCredit ? 'Price before credit' : 'Due at checkout'
  if (offer) {
    amountLabel = 'Regular price'
  } else if (trial !== undefined) {
    amountLabel = 'Due today if eligible'
  }
  return (
    <>
      <span className='flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 font-medium text-gray-100'>
        <span>{amountLabel}</span>
        <span className='text-base font-semibold tabular-nums'>
          {offer || trial === undefined ? price : '$0'} USD
        </span>
      </span>
      <span className='block'>
        {trial !== undefined && (
          <>
            Eligible accounts get {trial}. {!offer && <>Otherwise, {price} is due today. </>}
          </>
        )}
        {noteFor(method, period)}
      </span>
    </>
  )
}

export const PlanDescription = (props: PlanDescriptionProps) => {
  const { credit, selection, offer, signedIn } = props
  const { method } = selection
  return (
    <output
      aria-atomic='true'
      className='mt-4 block space-y-1 border-t border-white/10 pt-4 text-sm leading-5 text-gray-300'
    >
      {offer && (
        <span className='mb-3 block rounded-lg bg-emerald-400/10 px-3 py-2 text-emerald-100'>
          <strong className='block font-semibold wrap-anywhere'>{offer.label}</strong>
          <span className='wrap-anywhere'>{offer.code}</span>
          {signedIn
            ? ' applies automatically. Review your discount in Stripe before confirming.'
            : ' is for first-time subscribers. Sign in to check eligibility.'}
        </span>
      )}
      <PaymentTerms {...props} />
      {credit !== undefined && (
        <span className='block text-purple-200'>
          {method === 'paypal'
            ? `Your ${credit} account credit doesn’t apply to PayPal.`
            : `You have ${credit} in account credit. Check your next eligible invoice for the applied amount.`}
        </span>
      )}
      {method !== 'card' && (
        <span className='block text-xs text-gray-400'>
          {providers[method]} availability depends on your region.
        </span>
      )}
    </output>
  )
}
