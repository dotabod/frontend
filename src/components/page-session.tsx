'use client'

import type { Session } from 'next-auth'
import { SessionContext, useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'

import { holdSessionActions } from '@/lib/session-sync'

// This renders before the page, so its effect runs before the page can sign the user out.
// oxlint-disable-next-line sonarjs/function-name -- This is a component, but it only runs an effect and renders nothing.
const HoldSessionActions = ({ loading }: { loading: boolean }) => {
  useEffect(() => (loading ? holdSessionActions() : undefined), [loading])
  return null
}

/**
 * SessionProvider reads its session prop only when it mounts, and treats a failed request as signed
 * out. Use the session the server checked for this page until the browser has one of its own.
 */
export const PageSession = ({
  session,
  children,
}: {
  session?: Session | null
  children: ReactNode
}) => {
  const browser = useSession()
  const router = useRouter()
  const [status, setStatus] = useState(browser.status)
  // A page session older than the browser's "signed out" needs a new check by the server.
  const [outdated, setOutdated] = useState<Session | null>(null)

  if (status !== browser.status) {
    setStatus(browser.status)
    if (browser.status === 'unauthenticated') {
      setOutdated(session ?? null)
    }
  }

  const signedOut = browser.status === 'unauthenticated'
  const recheck = signedOut && Boolean(session) && session === outdated

  const rechecked = useRef<Session | null>(null)
  useEffect(() => {
    // Once per outdated session. The router changes on every navigation.
    if (recheck && rechecked.current !== outdated) {
      rechecked.current = outdated
      // The server redirects anyone who really is signed out or banned.
      router.refresh()
    }
  }, [recheck, outdated, router])

  useEffect(() => {
    // The browser's status can't change from signed out to signed out, so follow other tabs here.
    const onStorage = ({ key }: StorageEvent) => {
      if (key === 'nextauth.message' && signedOut && session) {
        setOutdated(session)
      }
    }
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('storage', onStorage)
    }
  }, [signedOut, session])

  const value = useMemo(
    () =>
      browser.status !== 'authenticated' && session && session !== outdated
        ? { data: session, status: 'authenticated' as const, update: browser.update }
        : browser,
    [browser, session, outdated],
  )

  return (
    <SessionContext.Provider value={value}>
      <HoldSessionActions loading={browser.status === 'loading'} />
      {children}
    </SessionContext.Provider>
  )
}
