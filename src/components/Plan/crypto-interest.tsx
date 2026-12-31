import { Bitcoin } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import useSWR from 'swr'

import { isDashboardPath } from '@/lib/dashboard-path'
import { Settings } from '@/lib/default-settings'
import { fetcher } from '@/lib/fetcher'
import { SETTINGS_SWR_OPTIONS, useUpdateSetting } from '@/lib/hooks/use-update-setting'
import type { PricePeriod } from '@/utils/subscription'
import { SubscriptionTier, TransactionType } from '@/utils/subscription-enums'

interface Interest {
  interested: boolean
  tier: SubscriptionTier
  transactionType: TransactionType
}

export const CryptoInterest = ({ period }: { period: PricePeriod }) => {
  const pathname = usePathname()
  const {
    data: interest,
    isSaving,
    loading,
    updateSetting,
  } = useUpdateSetting<Interest>(Settings.crypto_payment_interest)
  const { data, mutate } = useSWR<{ userCount: number }>(
    '/api/get-total-crypto-interest',
    fetcher,
    SETTINGS_SWR_OPTIONS,
  )
  const { interested } = interest
  const count = data?.userCount ?? 0

  const toggleInterest = () => {
    updateSetting({
      interested: !interested,
      tier: SubscriptionTier.PRO,
      transactionType: period === 'lifetime' ? TransactionType.LIFETIME : TransactionType.RECURRING,
    })
    void mutate({ userCount: Math.max(0, count + (interested ? -1 : 1)) }, false)
  }

  if (!isDashboardPath(pathname)) {
    return (
      <Link
        href='/dashboard/billing#compare-plans'
        prefetch={false}
        className='mt-2 block py-2 text-center text-sm text-purple-300! hover:underline'
      >
        Request crypto payments in billing
      </Link>
    )
  }

  return (
    <button
      type='button'
      disabled={loading || isSaving}
      onClick={toggleInterest}
      className='mt-2 flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md text-sm text-purple-300 hover:text-purple-200 focus-visible:outline-purple-200 disabled:cursor-wait'
    >
      <Bitcoin size={16} aria-hidden className='shrink-0' />
      {interested ? 'Remove my interest in crypto' : 'Request crypto payments'} ({count} interested)
    </button>
  )
}
