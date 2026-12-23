import { App, Button, Skeleton } from 'antd'
import { AlertTriangleIcon, ClockIcon, CreditCardIcon, GiftIcon } from 'lucide-react'
import { useState } from 'react'
import { useSWRConfig } from 'swr'
import { z } from 'zod'

import { BillingNotice } from '@/components/Billing/billing-notice'
import { useSubscriptionContext } from '@/contexts/subscription-context'
import { reportActionError } from '@/lib/report-error'
import type { SubscriptionRow } from '@/utils/subscription'

import type { GiftInfo, GiftSubInfo, StatusInfo } from './types'
import { canApplyGiftCredit } from './use-billing-summary'

const creditResult = z.object({ message: z.string().optional(), success: z.boolean() })
const applyCreditsErrorMessage = 'Could not apply credits. Try again or contact support.'

const applyCredits = async () => {
  try {
    const response = await fetch('/api/stripe/apply-gift-credit', {
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
    })
    if (response.ok) {
      return creditResult.parse(await response.json())
    }
  } catch (error) {
    reportActionError('Could not apply gift credit', error)
    // A failed request or malformed response cannot confirm that credit was applied.
  }
  return { message: applyCreditsErrorMessage, success: false }
}

const CreditAlert = ({ balance }: { balance: string }) => {
  const { message } = App.useApp()
  const { mutate } = useSWRConfig()
  const [applying, setApplying] = useState(false)

  const handleApplyCredits = async () => {
    setApplying(true)
    const key = 'applyCredits'
    void message.loading({ content: 'Applying credits…', key })
    const result = await applyCredits()
    if (!result.success) {
      void message.error({ content: result.message ?? applyCreditsErrorMessage, duration: 5, key })
      setApplying(false)
      return
    }
    void message.success({ content: 'Credits applied', duration: 2, key })
    await Promise.all([mutate('/api/settings'), mutate('/api/stripe/credit-balance')])
    setApplying(false)
  }

  return (
    <BillingNotice
      tone='info'
      icon={<GiftIcon size={18} />}
      title='Credit balance available'
      action={
        <Button
          type='primary'
          size='small'
          onClick={() => {
            void handleApplyCredits()
          }}
          loading={applying}
          disabled={applying}
        >
          {applying ? 'Applying…' : 'Apply credits now'}
        </Button>
      }
    >
      Use your {balance} credit to start Pro now, or it will apply automatically when you subscribe.
    </BillingNotice>
  )
}

interface SubscriptionAlertsProps {
  giftInfo: GiftInfo
  statusInfo: StatusInfo | null
  handlePortalAccess: () => Promise<void>
  isLoading: boolean
  hideManageButton?: boolean
  giftSubInfo?: GiftSubInfo
}

interface ManageAlertProps extends Pick<
  SubscriptionAlertsProps,
  'handlePortalAccess' | 'statusInfo' | 'isLoading'
> {
  subscription: SubscriptionRow | null
  inGracePeriod: boolean
}

const ManageAlert = ({
  handlePortalAccess,
  statusInfo,
  isLoading,
  subscription,
  inGracePeriod,
}: ManageAlertProps) => {
  const showRenewal =
    statusInfo?.type === 'warning' && subscription?.isGift !== true && !inGracePeriod
  const paymentFailed =
    statusInfo?.type === 'error' &&
    subscription?.status === 'PAST_DUE' &&
    Boolean(subscription.stripeCustomerId)
  const openPortal = () => {
    void handlePortalAccess()
  }

  if (showRenewal) {
    return (
      <BillingNotice
        tone='warning'
        icon={<ClockIcon size={18} />}
        title='Subscription ending soon'
        action={
          <Button size='small' type='primary' onClick={openPortal} loading={isLoading}>
            Renew now
          </Button>
        }
      >
        Renew to keep access to all Pro features.
      </BillingNotice>
    )
  }
  if (paymentFailed) {
    return (
      <BillingNotice
        tone='error'
        icon={<CreditCardIcon size={18} />}
        title='Payment failed'
        action={
          <Button size='small' type='primary' danger onClick={openPortal} loading={isLoading}>
            Update payment
          </Button>
        }
      >
        Update your payment method to restore access to Pro features.
      </BillingNotice>
    )
  }
  return null
}

export const SubscriptionAlerts = ({
  giftInfo,
  statusInfo,
  handlePortalAccess,
  isLoading,
  hideManageButton = false,
}: SubscriptionAlertsProps) => {
  const plan = useSubscriptionContext()
  const { subscription, isLifetimePlan, inGracePeriod, formattedCreditBalance } = plan

  if (plan.isLoading) {
    return (
      <div className='flex flex-col gap-4'>
        <Skeleton.Input active size='large' className='w-full' />
      </div>
    )
  }

  const hasComplimentaryAccess =
    inGracePeriod && !isLifetimePlan && (subscription?.stripeSubscriptionId ?? '') === ''
  return (
    <div className='flex flex-col gap-4'>
      {canApplyGiftCredit(plan) && <CreditAlert balance={formattedCreditBalance} />}

      {!hideManageButton && (
        <ManageAlert
          handlePortalAccess={handlePortalAccess}
          statusInfo={statusInfo}
          isLoading={isLoading}
          subscription={subscription}
          inGracePeriod={inGracePeriod}
        />
      )}
      {hasComplimentaryAccess && !giftInfo.hasGifts && (
        <BillingNotice
          tone='info'
          icon={<AlertTriangleIcon size={18} />}
          title='Complimentary Pro access is active'
        >
          You can keep using Pro features right now without opening Stripe.
        </BillingNotice>
      )}
    </div>
  )
}
