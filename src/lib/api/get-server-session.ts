import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession as getNextServerSession } from 'next-auth'
import type { AuthOptions, Session } from 'next-auth'
import { decode } from 'next-auth/jwt'

import { accountStatus } from '@/lib/server/account-status'

type SessionArgs = [NextApiRequest, NextApiResponse, AuthOptions]

const withAccountId = async (session: Session) => {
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
const requestStatus = new WeakMap<NextApiRequest, ReturnType<typeof accountStatus>>()

// Only for routes that must answer whatever the account's status is.
export const getServerSessionForAnyStatus = async (...args: SessionArgs) => {
  const session: Session | null = await getNextServerSession(...args)
  return session && (await withAccountId(session))
}

// Applies the dashboard's account status rule: an account that may not open the dashboard gets the
// same answer as a request with no session. If the status can't be read, the request fails.
export const getServerSession = async (...args: SessionArgs) => {
  const session: Session | null = await getNextServerSession(...args)
  if (!session || (session.user?.id ?? '') === '') {
    return null
  }
  const [req] = args
  const status = requestStatus.get(req) ?? accountStatus(session.user)
  requestStatus.set(req, status)
  return (await status) === 'active' ? await withAccountId(session) : null
}
