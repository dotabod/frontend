import useSWR from 'swr'

import { fetcher } from '@/lib/fetcher'
import { SETTINGS_SWR_OPTIONS } from '@/lib/hooks/use-update-setting'

// Notifications shown in the dashboard bell, discriminated by `type`.
interface BaseNotification {
  id: string
  createdAt: string
  read?: boolean
}
interface GiftNotification extends BaseNotification {
  type: 'GIFT_SUBSCRIPTION'
  senderName: string
  giftMessage?: string | null
  giftType: 'monthly' | 'annual' | 'lifetime'
  giftQuantity?: number
}
interface NewFeatureNotification extends BaseNotification {
  type: 'NEW_FEATURE'
}
type AppNotification = GiftNotification | NewFeatureNotification

interface Notifications {
  notifications: AppNotification[]
  hasLifetime: boolean
}

// The bell and the gift toast share a cache key, including after either marks a gift read.
export const useNotifications = () =>
  useSWR<Notifications>('/api/notifications?includeRead=true', fetcher, {
    ...SETTINGS_SWR_OPTIONS,
    errorRetryCount: 3,
    errorRetryInterval: 5000,
    loadingTimeout: 8000,
    onErrorRetry: (_error, _key, _config, revalidate, { retryCount }) => {
      if (retryCount < 3) {
        setTimeout(() => {
          void revalidate({ retryCount })
        }, 5000)
      }
    },
  })
