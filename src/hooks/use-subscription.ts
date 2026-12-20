import { createContext, useContext } from 'react'

import { reloadForMissingAppShell } from '@/lib/chunk-reload'
import { canAccessFeature } from '@/utils/subscription'
import type { FeatureTier, GenericFeature, SubscriptionRow } from '@/utils/subscription'

export interface SubscriptionContextType {
  subscription: SubscriptionRow | null
  isLoading: boolean
  isSubscribed: boolean
}

export const SubscriptionContext = createContext<SubscriptionContextType | null>(null)

export const useSubscription = function useSubscription() {
  const context = useContext(SubscriptionContext)
  if (!context) {
    // _app always provides this, so a missing provider means the _app chunk failed to load.
    reloadForMissingAppShell()
    throw new Error('useSubscription must be used within SubscriptionProvider')
  }
  return context
}

export const useFeatureAccess = function useFeatureAccess(feature?: FeatureTier | GenericFeature) {
  const { subscription, isLoading } = useSubscription()

  if (!feature) {
    return {
      hasAccess: true,
      requiredTier: null,
    }
  }

  return {
    ...canAccessFeature(feature, subscription),
    isLoading,
  }
}
