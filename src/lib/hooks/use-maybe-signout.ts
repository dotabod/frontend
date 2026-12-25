import { signOut, useSession } from 'next-auth/react'
import { useEffect, useRef } from 'react'
import useSWR from 'swr'
import { z } from 'zod'

import { fetcher } from '@/lib/fetcher'
import { sessionSynced } from '@/lib/session-sync'
import { SETTINGS_SWR_OPTIONS } from '@/lib/settings-swr'

const refreshPath = '/api/check-requires-refresh'
const checkRefresh = async () => z.boolean().parse(await fetcher(refreshPath))

const signOutForSetup = async () => {
  await sessionSynced()
  await signOut({ callbackUrl: '/login?setup-scopes', redirect: true })
}

const useMaybeSignout = (skip = false) => {
  const { data: session, status } = useSession()
  const user = session?.user
  const eligible =
    status === 'authenticated' && user?.isImpersonating !== true && user?.role !== 'chatter'
  const scope = user?.scope ?? ''
  const incomplete = scope.length > 10 && !scope.includes('moderator:read:followers')

  // A cached refresh flag belongs to the account that requested it.
  const { data: requiresRefresh } = useSWR(
    eligible && !skip && !incomplete ? [refreshPath, user?.id] : null,
    checkRefresh,
    SETTINGS_SWR_OPTIONS,
  )

  const shouldSignOut = eligible && (incomplete || requiresRefresh === true)
  const signOutId = shouldSignOut ? (user?.id ?? null) : null
  const signingOut = useRef<string | null>(null)
  useEffect(() => {
    if (signOutId !== null && signingOut.current !== signOutId) {
      void signOutForSetup()
    }
    signingOut.current = signOutId
  }, [signOutId])
}

export default useMaybeSignout
