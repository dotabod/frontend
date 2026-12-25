import { getSession } from 'next-auth/react'
import { useEffect, useRef } from 'react'

let pending: Promise<unknown> = Promise.resolve()

/**
 * A session from page props skips the provider's first request. That request also tells other
 * open tabs to refetch, so they don't keep showing a channel this browser has switched away from.
 */
export const syncSession = () => {
  pending = getSession()
}

/** Session responses renew the cookie, so one that lands after a sign-out would undo it. */
export const sessionSynced = async () => {
  await pending
}

/** Call this above the page, so its effect runs before the page can sign the user out. */
export const useSessionSync = (sessionFromProps: boolean) => {
  // The provider reads its session prop only when it mounts, so later navigations don't count.
  const initial = useRef(sessionFromProps)
  useEffect(() => {
    if (initial.current) {
      syncSession()
    }
  }, [])
}
