import { Badge, Skeleton, Tag, Tooltip } from 'antd'
import { CrownIcon, Wallet } from 'lucide-react'
import { useSession } from 'next-auth/react'
import Image from 'next/image'
import Link from 'next/link'
import { z } from 'zod'

import type { StatusInfo } from '@/components/Subscription/types'
import { useSubscriptionContext } from '@/contexts/subscription-context'
import { getSubscriptionStatusInfo } from '@/utils/subscription'

import { plans } from '../Plan/plans'

const credit = z.object({ creditBalance: z.coerce.number().optional() })

const getSubscriptionBadge = (
  lifetime: boolean,
  hasActivePlan: boolean,
  inGracePeriod: boolean,
  creditBalance: number,
) => {
  // Priority order: Lifetime > Gift > Pro > Grace Period
  if (lifetime) {
    return {
      color: 'black',
      icon: <CrownIcon size={14} className='inline-block flex-shrink-0' />,
      text: 'Lifetime Pro',
      tooltip: 'Lifetime Pro Subscriber',
    }
  }

  // If user has a regular subscription and credit balance
  if (hasActivePlan && creditBalance > 0) {
    return {
      color: 'gold',
      icon: (
        <div className='relative'>
          <CrownIcon size={14} className='inline-block flex-shrink-0' />
          <Wallet size={10} className='absolute -end-2 -top-1 text-amber-400' />
        </div>
      ),
      text: 'Pro + Credit',
      tooltip: 'Pro Subscriber with Credit Balance',
    }
  }

  if (hasActivePlan) {
    return {
      color: 'gold',
      icon: <CrownIcon size={14} className='inline-block flex-shrink-0' />,
      text: 'Pro',
      tooltip: 'Pro Subscriber',
    }
  }

  if (creditBalance > 0) {
    return {
      color: 'green',
      icon: <Wallet size={14} className='inline-block flex-shrink-0' />,
      text: 'Credit Balance',
      tooltip: 'Credit balance available - subscribe to use it',
    }
  }

  if (inGracePeriod) {
    return {
      color: 'blue',
      icon: <CrownIcon size={14} className='inline-block flex-shrink-0' />,
      text: 'Free Trial',
      tooltip: 'Using Pro features during free trial period',
    }
  }

  return null
}

const commonClasses = 'flex items-center gap-2'
const defaultTitle = 'Manage your subscription'

interface BadgeProps {
  currentPlan: (typeof plans)[number] | undefined
  statusInfo: StatusInfo | null
}

const CollapsedBadge = ({
  currentPlan,
  statusInfo,
  isLifetimePlan,
}: BadgeProps & { isLifetimePlan: boolean }) => {
  const status = statusInfo?.type ?? 'default'
  const lifetime = currentPlan?.tier === 'PRO' && isLifetimePlan
  return (
    <div
      className={`${commonClasses} mx-auto justify-center transition-opacity duration-200 hover:scale-110 hover:cursor-pointer hover:opacity-90`}
    >
      <Tooltip title={statusInfo?.message ?? defaultTitle} placement='right'>
        <Link prefetch={false} href='/dashboard/billing'>
          <Badge status={status === 'info' ? 'processing' : status} dot>
            <div className={commonClasses}>
              {lifetime ? (
                <Image
                  src='https://cdn.betterttv.net/emote/609431bc39b5010444d0cbdc/3x.webp'
                  alt='Lifetime'
                  width={24}
                  height={24}
                />
              ) : (
                currentPlan?.logo
              )}
            </div>
          </Badge>
        </Link>
      </Tooltip>
    </div>
  )
}

const ExpandedBadge = ({
  currentPlan,
  statusInfo,
  isLoading,
  badgeDetails,
}: BadgeProps & { isLoading: boolean; badgeDetails: ReturnType<typeof getSubscriptionBadge> }) => (
  <div className={`${commonClasses} justify-center`}>
    <Tooltip title={badgeDetails?.tooltip ?? statusInfo?.message ?? defaultTitle}>
      <Link prefetch={false} href='/dashboard/billing' className='no-underline'>
        {isLoading || !currentPlan ? (
          <Skeleton.Button active size='small' block className='w-16! min-w-0! rounded-md' />
        ) : (
          <Tag
            color={badgeDetails?.color ?? statusInfo?.badge}
            variant={badgeDetails?.color === 'black' ? 'solid' : undefined}
            className='m-0! rounded-md! px-2! py-0.5! transition-colors hover:border-purple-400!'
          >
            <div className='flex items-center justify-center gap-1.5 font-medium'>
              {badgeDetails?.icon}
              {badgeDetails?.text ?? `${currentPlan.name} Plan`}
            </div>
            {!badgeDetails && statusInfo?.message !== undefined && (
              <div className='mt-1 w-full text-center text-xs break-words opacity-90'>
                {statusInfo.message}
              </div>
            )}
          </Tag>
        )}
      </Link>
    </Tooltip>
  </div>
)

export const SubscriptionBadge = ({ collapsed }: { collapsed: boolean }) => {
  const { data } = useSession()
  const { subscription, hasActivePlan, inGracePeriod, isLoading, isLifetimePlan } =
    useSubscriptionContext()
  const currentPlan = plans.find((plan) => plan.tier === subscription?.tier)

  const statusInfo = getSubscriptionStatusInfo(
    subscription?.status,
    subscription?.cancelAtPeriodEnd,
    subscription?.currentPeriodEnd,
    subscription?.transactionType,
    subscription?.stripeSubscriptionId,
  )

  if (data?.user?.isImpersonating === true) {
    return null
  }

  if (collapsed) {
    return (
      <CollapsedBadge
        currentPlan={currentPlan}
        statusInfo={statusInfo}
        isLifetimePlan={isLifetimePlan}
      />
    )
  }

  const creditBalance = credit.safeParse(subscription?.metadata).data?.creditBalance ?? 0
  const badgeDetails = getSubscriptionBadge(
    isLifetimePlan,
    hasActivePlan,
    inGracePeriod,
    creditBalance,
  )
  return (
    <ExpandedBadge
      currentPlan={currentPlan}
      badgeDetails={badgeDetails}
      statusInfo={statusInfo}
      isLoading={isLoading}
    />
  )
}
