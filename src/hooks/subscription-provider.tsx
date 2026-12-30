import { createSelector } from '@reduxjs/toolkit'
import { useParams, usePathname } from 'next/navigation'
import useSWR from 'swr'

import { SubscriptionContext } from '@/hooks/use-subscription'
import type { SubscriptionContextType } from '@/hooks/use-subscription'
import { fetcher } from '@/lib/fetcher'
import { SettingsListContext } from '@/lib/hooks/use-setting-enabled'
import type { SettingsList } from '@/lib/hooks/use-setting-enabled'
import { settingsPath, SETTINGS_SWR_OPTIONS } from '@/lib/settings-swr'
import { isSubscriptionActive } from '@/utils/subscription'
import type { SubscriptionRow } from '@/utils/subscription'

interface SettingsSubscriptionResponse {
  settings?: SettingsList
  subscription?: SubscriptionRow | null
}

// Settings edits replace the outer response while the subscription stays the same.
// Keep the value stable for every subscriber outside the settings list.
const selectSubscription = createSelector(
  [
    (row: SubscriptionRow | null) => row,
    (_row: SubscriptionRow | null, loading: boolean) => loading,
  ],
  (row, isLoading): SubscriptionContextType => ({
    isLoading,
    isSubscribed: isSubscriptionActive({ status: row?.status }),
    subscription: row && {
      ...row,
      currentPeriodEnd: row.currentPeriodEnd ? new Date(row.currentPeriodEnd) : null,
    },
  }),
)

export const SubscriptionProviderMain = ({ children }: { children: React.ReactNode }) => {
  const pathname = usePathname()
  const { userId } = useParams()
  const { data, isLoading } = useSWR<SettingsSubscriptionResponse>(
    settingsPath(pathname, userId),
    fetcher,
    SETTINGS_SWR_OPTIONS,
  )
  const value = selectSubscription(data?.subscription ?? null, isLoading)
  return (
    <SubscriptionContext.Provider value={value}>
      <SettingsListContext.Provider value={data?.settings}>{children}</SettingsListContext.Provider>
    </SubscriptionContext.Provider>
  )
}
