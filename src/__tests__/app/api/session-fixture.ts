import type { Prisma, User } from '@prisma/client'
import type { Session } from 'next-auth'
import type { JWT } from 'next-auth/jwt'
import { vi } from 'vitest'

import { createMockSession } from '@/__tests__/utils/mock-factories'
import prisma from '@/lib/db'

// Auth providers validate their configuration when each route module is loaded.
vi.stubEnv('NEXTAUTH_SECRET', 'session-fixture')
vi.stubEnv('TWITCH_CLIENT_ID', 'mock-client-id')
vi.stubEnv('TWITCH_CLIENT_SECRET', 'mock-client-secret')

const sessions = await import('@/lib/api/get-server-session')
export const getServerSession = vi.spyOn(sessions, 'getServerSession')

export const apiSession = (user?: Partial<Session['user']>): Session => {
  const { data } = createMockSession()
  return { ...data, user: { ...data.user, ...user } }
}

export const subscriptions = await import('@/utils/subscription')
export const subscriptionLookup = await import('@/lib/server/get-subscription')

export const activeSubscription = (tier: 'FREE' | 'PRO' = 'PRO') => ({
  cancelAtPeriodEnd: false,
  createdAt: new Date(),
  currentPeriodEnd: null,
  giftDetails: null,
  id: 'subscription-id',
  isGift: false,
  metadata: {},
  status: 'ACTIVE' as const,
  stripeCustomerId: null,
  stripePriceId: null,
  stripeSubscriptionId: null,
  tier,
  transactionType: 'RECURRING' as const,
})

const users: {
  findUnique: (args: Prisma.UserFindUniqueArgs) => Promise<Pick<User, 'bannedAt'> | null>
} = prisma.user
export const accountLookup = vi.spyOn(users, 'findUnique')

// Exercises NextAuth's normal cookie/session path, for an account in good standing.
export const sessionCookies = async (
  id: string,
  role?: Session['user']['role'],
  claims?: Partial<JWT>,
) => {
  accountLookup.mockResolvedValue({ bannedAt: null })
  const { encode } = await import('next-auth/jwt')
  // The auth module keeps the secret it was loaded with, and signs managed channel IDs with it.
  const secret = 'session-fixture'
  vi.stubEnv('NEXTAUTH_SECRET', secret)
  vi.stubEnv('NEXTAUTH_URL', 'https://dotabod.com')
  const token = await encode({ secret, token: { ...apiSession({ id, role }).user, ...claims } })
  return { '__Secure-next-auth.session-token': token }
}
