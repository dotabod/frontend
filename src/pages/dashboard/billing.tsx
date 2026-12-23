import { App } from 'antd'
import { useSession } from 'next-auth/react'
import Head from 'next/head'
import type { ReactElement } from 'react'
import { useState } from 'react'
import { z } from 'zod'

import { BillingOverview } from '@/components/Billing/billing-overview'
import { BillingPlans } from '@/components/Billing/billing-plans'
import { PaymentStatusAlert } from '@/components/Billing/payment-status-alert'
import DashboardShell from '@/components/Dashboard/dashboard-shell'
import Header from '@/components/Dashboard/header'
import { SubscriptionAlerts } from '@/components/Subscription/subscription-alerts'
import { useSubscriptionContext } from '@/contexts/subscription-context'
import { reportActionError } from '@/lib/report-error'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'
import { getSubscriptionStatusInfo } from '@/utils/subscription'

const PORTAL_FALLBACK_ERROR = "We couldn't open Stripe billing. Try again in a moment."

// Empty gift info to pass to SubscriptionAlerts (to maintain compatibility)
const emptyGiftInfo = {
  giftCount: 0,
  giftMessage: '',
  hasGifts: false,
  hasLifetime: false,
}

const portalResult = z.object({
  code: z.string().optional(),
  error: z.string().optional(),
  guidance: z.string().optional(),
  url: z.string().optional(),
})

const readPortal = async (response: Response) => {
  try {
    const result: unknown = await response.json()
    return portalResult.safeParse(result).data
  } catch {
    return null
  }
}

const BillingPage = () => {
  const { message } = App.useApp()
  const [isLoading, setIsLoading] = useState(false)
  const { data: session } = useSession()
  const { subscription } = useSubscriptionContext()

  const statusInfo = getSubscriptionStatusInfo(
    subscription?.status,
    subscription?.cancelAtPeriodEnd,
    subscription?.currentPeriodEnd,
    subscription?.transactionType,
    subscription?.stripeSubscriptionId,
  )

  const openPortal = async () => {
    try {
      const response = await fetch('/api/stripe/portal', {
        method: 'POST',
      })

      const payload = await readPortal(response)

      if (!response.ok) {
        if (payload?.code === 'NO_STRIPE_CUSTOMER') {
          message.info(
            payload?.guidance ??
              "We don't have a Stripe billing profile on file for your account. Contact support if you're still being charged.",
          )
          return
        }

        message.error(payload?.guidance ?? payload?.error ?? PORTAL_FALLBACK_ERROR)
        return
      }

      if (payload?.url === undefined || payload.url === '') {
        message.error("Stripe didn't return a billing URL. Try again in a moment.")
        return
      }

      window.location.href = payload.url
    } catch (error) {
      reportActionError('Could not open the billing portal', error)
      message.error(PORTAL_FALLBACK_ERROR)
    }
  }

  const handlePortalAccess = async () => {
    setIsLoading(true)
    await openPortal().finally(() => {
      setIsLoading(false)
    })
  }

  if (session?.user?.isImpersonating === true) {
    return null
  }

  return (
    <>
      <Head>
        <title>Dotabod | Billing</title>
      </Head>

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
        <BillingPlans showTitle={false} />
      </section>
    </>
  )
}

BillingPage.getLayout = function getLayout(page: ReactElement) {
  return (
    <DashboardShell
      seo={{
        canonicalUrl: 'https://dotabod.com/dashboard/billing',
        description: 'Manage your Dotabod subscription and billing information.',
        noindex: true,
        title: 'Billing | Dotabod Dashboard',
      }}
    >
      {page}
    </DashboardShell>
  )
}

export const getServerSideProps = requireDashboardAccess()

export default BillingPage
