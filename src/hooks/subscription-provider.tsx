import { useRouter } from 'next/router'
import { createContext, useMemo } from 'react'
import useSWR from 'swr'

import { fetcher } from '@/lib/fetcher'
import { SettingsListContext } from '@/lib/hooks/use-setting-enabled'
import type { SettingsList } from '@/lib/hooks/use-setting-enabled'
import { SETTINGS_SWR_OPTIONS } from '@/lib/hooks/use-update-setting'
import { isSubscriptionActive } from '@/utils/subscription'
import type { SubscriptionRow } from '@/utils/subscription'

interface SubscriptionContextType {
  subscription: SubscriptionRow | null
  isLoading: boolean
  isSubscribed: boolean
}

interface SettingsSubscriptionResponse {
  settings?: SettingsList
  subscription?: SubscriptionRow | null
}

export const SubscriptionContext = createContext<SubscriptionContextType | null>(null)

export const SubscriptionProviderMain = ({ children }: { children: React.ReactNode }) => {
  const router = useRouter()
  const queryUserId = router.query.userId
  const userId = Array.isArray(queryUserId) ? queryUserId[0] : queryUserId

  const routeNeedsSubscription =
    router.pathname.startsWith('/dashboard') || router.pathname.startsWith('/overlay')

  const shouldFetch = router.isReady && (Boolean(userId) || routeNeedsSubscription)
  const subscriptionPath = shouldFetch
    ? userId
      ? `/api/settings?id=${userId}`
      : '/api/settings'
    : null
  const { data, isLoading } = useSWR<SettingsSubscriptionResponse>(
    subscriptionPath,
    fetcher,
    SETTINGS_SWR_OPTIONS,
  )

  // Transform data to add proper Date objects for currentPeriodEnd
  const subscription = useMemo<SubscriptionRow | null>(() => {
    if (!data?.subscription) {
      return null
    }

    const rawSubscription = data.subscription
    return {
      ...rawSubscription,
      currentPeriodEnd: rawSubscription.currentPeriodEnd
        ? new Date(rawSubscription.currentPeriodEnd)
        : null,
    }
  }, [data])

  return (
    <SubscriptionContext.Provider
      value={{
        isLoading,
        isSubscribed: isSubscriptionActive({ status: subscription?.status }),
        subscription,
      }}
    >
      <SettingsListContext.Provider value={data?.settings}>{children}</SettingsListContext.Provider>
    </SubscriptionContext.Provider>
  )
}
