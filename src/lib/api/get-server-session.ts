import type { Session } from 'next-auth'
import { decode } from 'next-auth/jwt'
import type { NextRequest } from 'next/server'

import { accountStatus } from '@/lib/server/account-status'
import { readSession } from '@/lib/server/read-session'

export const withAccountId = async (session: Session) => {
  const secret = process.env.NEXTAUTH_SECRET
  if (secret === undefined || secret === '') {
    throw new Error('NEXTAUTH_SECRET is not set')
  }

  let authenticatedUserId: string | null = session.user?.id ?? null
  if (session.user?.isImpersonating) {
    const decryptedId = await decode({
      secret,
      token: session.user.id,
    })
    authenticatedUserId = decryptedId?.id ?? null
  }

  if (authenticatedUserId === null || authenticatedUserId === '') {
    return null
  }

  return {
    ...session,
    user: { ...session.user, id: authenticatedUserId },
  }
}

// Middleware and handlers each read the session, so one request shares one status lookup.
const requestStatus = new WeakMap<NextRequest, ReturnType<typeof accountStatus>>()

// Only for routes that must answer whatever the account's status is.
export const getServerSessionForAnyStatus = async (request: NextRequest) => {
  const session = await readSession(request)
  return session && (await withAccountId(session))
}

// Applies the dashboard's account status rule: an account that may not open the dashboard gets the
// same answer as a request with no session. If the status can't be read, the request fails.
export const getServerSession = async (request: NextRequest) => {
  const session = await readSession(request)
  if (!session || (session.user?.id ?? '') === '') {
    return null
  }
  const status = requestStatus.get(request) ?? accountStatus(session.user)
  requestStatus.set(request, status)
  return (await status) === 'active' ? await withAccountId(session) : null
}
