import type { Session } from 'next-auth'
import { decode } from 'next-auth/jwt'

import prisma from '@/lib/db'

// While managing a channel, session.user.id is an encrypted token naming the channel and its manager.
// Returns null when either is unknown, including sessions issued before the manager was recorded.
const accountIds = async (user: Session['user']) => {
  if (!user.isImpersonating) {
    return [user.id]
  }
  try {
    const managed = await decode({ secret: process.env.NEXTAUTH_SECRET ?? '', token: user.id })
    const ids = [managed?.id ?? '', managed?.managerId ?? '']
    return ids.includes('') ? null : ids
  } catch {
    return null
  }
}

// Takes the user from next-auth's own session, whose managed-channel ID is still encrypted.
// A database error is thrown: callers must not treat an unknown status as active.
export const accountStatus = async (
  user: Session['user'],
): Promise<'active' | 'banned' | 'sign-in-again'> => {
  const ids = await accountIds(user)
  if (ids === null) {
    return 'sign-in-again'
  }
  const accounts = await Promise.all(
    ids.map(
      async (id) => await prisma.user.findUnique({ select: { bannedAt: true }, where: { id } }),
    ),
  )
  return accounts.some((account) => account?.bannedAt) ? 'banned' : 'active'
}
