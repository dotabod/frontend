import { createSelector } from '@reduxjs/toolkit'
import { usePathname } from 'next/navigation'
import { createContext, useContext } from 'react'
import type { ReactNode } from 'react'
import useSWR from 'swr'

import { useSubscription as useSubscriptionData } from '@/hooks/use-subscription'
import { reloadForMissingAppShell } from '@/lib/chunk-reload'
import { isDashboardPath } from '@/lib/dashboard-path'
import { fetcher } from '@/lib/fetcher'
import { SETTINGS_SWR_OPTIONS } from '@/lib/settings-swr'
import { hasPaidPlan, isInGracePeriod } from '@/utils/subscription'
import type { SubscriptionRow } from '@/utils/subscription'

// Define the expected response shape for credit balance
interface CreditBalanceResponse {
  formatted: string
  balance: number
}

interface SubscriptionContextType {
  subscription: SubscriptionRow | null
  isLoading: boolean
  inGracePeriod: boolean
  hasActivePlan: boolean
  isLifetimePlan: boolean
  isPro: boolean
  isFree: boolean
  creditBalance: number
  formattedCreditBalance: string
}

const SubscriptionContext = createContext<SubscriptionContextType | undefined>(undefined)

const selectPlan = createSelector(
  [
    (state: ReturnType<typeof useSubscriptionData>) => state,
    (_state: ReturnType<typeof useSubscriptionData>, balance?: CreditBalanceResponse) => balance,
    (
      _state: ReturnType<typeof useSubscriptionData>,
      _balance: CreditBalanceResponse | undefined,
      grace: boolean,
    ) => grace,
  ],
  ({ subscription, isLoading }, balance, inGracePeriod): SubscriptionContextType => {
    const isPro = subscription?.tier === 'PRO' || inGracePeriod
    return {
      creditBalance: balance?.balance ?? 0,
      formattedCreditBalance: balance?.formatted ?? '$0.00',
      hasActivePlan: hasPaidPlan(subscription),
      inGracePeriod,
      isFree: !isPro,
      isLifetimePlan: subscription?.transactionType === 'LIFETIME',
      isLoading,
      isPro,
      subscription,
    }
  },
)

export const SubscriptionProvider = ({ children }: { children: ReactNode }) => {
  const pathname = usePathname()
  const state = useSubscriptionData()
  const creditBalanceKey = isDashboardPath(pathname) ? '/api/stripe/credit-balance' : null
  // Fetch credit balance and specify the response type
  const { data: creditBalanceData } = useSWR<CreditBalanceResponse>(
    creditBalanceKey,
    fetcher,
    SETTINGS_SWR_OPTIONS,
  )

  const value = selectPlan(state, creditBalanceData, isInGracePeriod())
  return <SubscriptionContext.Provider value={value}>{children}</SubscriptionContext.Provider>
}

export const useSubscriptionContext = function useSubscriptionContext() {
  const context = useContext(SubscriptionContext)
  if (context === undefined) {
    // Every layout provides this, so a missing provider means its chunk failed to load.
    reloadForMissingAppShell()
    throw new Error('useSubscriptionContext must be used within a SubscriptionProvider')
  }
  return context
}
