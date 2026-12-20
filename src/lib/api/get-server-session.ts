import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession as getNextServerSession } from 'next-auth'
import type { AuthOptions, Session } from 'next-auth'
import { decode } from 'next-auth/jwt'

export const getServerSession = async (...args: [NextApiRequest, NextApiResponse, AuthOptions]) => {
  const session: Session | null = await getNextServerSession(...args)
  if (!session) {
    return null
  }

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
