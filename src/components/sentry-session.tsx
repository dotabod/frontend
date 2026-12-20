import { setUser } from '@sentry/nextjs'
import { useSession } from 'next-auth/react'
import { useEffect } from 'react'

import { useCookiePreferences } from '@/lib/cookie-manager'

export const useSentrySession = () => {
  const { data, status } = useSession()
  const { preferences, loaded } = useCookiePreferences()

  useEffect(() => {
    // Only set Sentry user data if analytics is enabled and user is authenticated
    if (Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN) && loaded) {
      if (status === 'authenticated' && preferences.analytics) {
        setUser({
          email: data?.user?.email ?? undefined,
          id: data?.user?.id,
          isImpersonating: data?.user?.isImpersonating,
          locale: data?.user?.locale,
          twitchId: data?.user?.twitchId,
          username: data?.user?.name,
        })
      } else {
        // Clear user data if analytics is disabled
        setUser(null)
      }
    }
  }, [
    status,
    data?.user?.id,
    data?.user?.name,
    data?.user?.email,
    data?.user?.twitchId,
    data?.user?.locale,
    data?.user?.isImpersonating,
    preferences.analytics,
    loaded,
  ])
}
