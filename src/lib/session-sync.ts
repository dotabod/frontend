import { getSession, signOut, useSession } from 'next-auth/react'
import { useEffect, useRef } from 'react'

const SYNC_WAIT_MS = 3000
const RENEW_EVERY_MS = 60 * 60 * 1000

let pending: Promise<unknown> = Promise.resolve()

/**
 * A session from page props skips the provider's first request. That request also tells other
 * open tabs to refetch, so they don't keep showing a channel this browser has switched away from.
 */
export const syncSession = () => {
  pending = getSession()
}

/** Makes sign-outs wait for the provider's own first request too, until the returned call. */
export const holdSessionActions = () => {
  const request = Promise.withResolvers<undefined>()
  pending = request.promise
  return () => {
    request.resolve(undefined)
  }
}

/**
 * Session responses renew the cookie, so one that lands after a sign-out or a channel switch would
 * undo it. Wait for this before either. A stalled request must not trap the user, so the wait ends.
 */
export const sessionSynced = async () => {
  const limit = Promise.withResolvers<undefined>()
  const timer = setTimeout(limit.resolve, SYNC_WAIT_MS, undefined)
  await Promise.race([pending, limit.promise])
  clearTimeout(timer)
}

/** Use this for every sign-out from the dashboard. */
export const signOutAfterSync = async (options?: { callbackUrl?: string }) => {
  await sessionSynced()
  await signOut(options)
}

/**
 * Only /api/auth/session renews the three-day cookie, so a tab left open has to keep asking. Not
 * SessionProvider's refetchInterval: a failed request there shows the user as signed out, and
 * sign-outs don't wait for it.
 */
export const useSessionRenewal = () => {
  const signedIn = useSession().status === 'authenticated'
  useEffect(() => {
    const timer = setInterval(() => {
      if (signedIn) {
        // Only the cookie needs this, so don't tell other tabs to refetch.
        pending = getSession({ broadcast: false })
      }
    }, RENEW_EVERY_MS)
    return () => {
      clearInterval(timer)
    }
  }, [signedIn])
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
