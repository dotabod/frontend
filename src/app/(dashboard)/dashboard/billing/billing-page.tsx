'use client'

import { useSession } from 'next-auth/react'
import { useSearchParams } from 'next/navigation'

import { BillingOverview } from '@/components/Billing/billing-overview'
import { BillingPlans } from '@/components/Billing/billing-plans'
import { PaymentStatusAlert } from '@/components/Billing/payment-status-alert'
import Header from '@/components/Dashboard/header'
import { SubscriptionAlerts } from '@/components/Subscription/subscription-alerts'
import { useSubscriptionContext } from '@/contexts/subscription-context'
import { useBillingPortal } from '@/lib/hooks/use-billing-portal'
import { getSubscriptionStatusInfo } from '@/utils/subscription'

// Empty gift info to pass to SubscriptionAlerts (to maintain compatibility)
const emptyGiftInfo = {
  giftCount: 0,
  giftMessage: '',
  hasGifts: false,
  hasLifetime: false,
}

const BillingPage = () => {
  const { handlePortalAccess, isLoading } = useBillingPortal()
  const { data: session } = useSession()
  const { subscription } = useSubscriptionContext()
  const searchParams = useSearchParams()

  const statusInfo = getSubscriptionStatusInfo(
    subscription?.status,
    subscription?.cancelAtPeriodEnd,
    subscription?.currentPeriodEnd,
    subscription?.transactionType,
    subscription?.stripeSubscriptionId,
  )

  if (session?.user?.isImpersonating === true) {
    return null
  }

  return (
    <>
      <Header title='Billing' />

      <div className='space-y-4'>
        <PaymentStatusAlert />
        <BillingOverview isLoading={isLoading} onOpenPortal={handlePortalAccess} />
        <SubscriptionAlerts
          giftInfo={emptyGiftInfo}
          statusInfo={statusInfo}
          handlePortalAccess={handlePortalAccess}
          isLoading={isLoading}
          hideManageButton
        />
      </div>

      <section className='border-t border-gray-700 pt-6' id='compare-plans'>
        <h2 className='text-xl font-semibold text-gray-100'>Compare plans</h2>
        <p className='mt-1 mb-4 text-sm text-gray-400'>
          Choose a billing period to compare prices. Changes take effect at checkout.
        </p>
        <BillingPlans showTitle={false} searchParams={searchParams} />
      </section>
    </>
  )
}

export default BillingPage
