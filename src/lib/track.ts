import { useCallbackRef } from '@mantine/hooks'
import { useSession } from 'next-auth/react'

import { analyticsEnabled } from './cookie-manager'

type EventProperties = Record<string, string | number | boolean | null | undefined>

const queueEvent = (properties: EventProperties) => {
  window.dataLayer ??= []
  window.dataLayer.push(properties)
}

export const useTrack = () => {
  const twitchId = useSession().data?.user?.twitchId
  // Check the latest consent at dispatch time. A settings change shouldn't
  // restart every socket listener or replay an old analytics event.
  return useCallbackRef((event: string, properties?: EventProperties) => {
    if (!analyticsEnabled()) {
      return
    }
    // The same default GTM queue is initialized by ConsentScripts in AppProviders.
    queueEvent({ event, user: twitchId ?? '', ...properties })
  })
}
