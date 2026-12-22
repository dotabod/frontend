import type { Session } from 'next-auth'
import { vi } from 'vitest'

import { createMockSession } from '@/__tests__/utils/mock-factories'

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

// These routes use NextAuth directly, so exercise its normal cookie/session path.
export const sessionCookies = async (id: string, role?: Session['user']['role']) => {
  const { encode } = await import('next-auth/jwt')
  const secret = 'api-session-fixture'
  vi.stubEnv('NEXTAUTH_SECRET', secret)
  vi.stubEnv('NEXTAUTH_URL', 'https://dotabod.com')
  const token = await encode({ secret, token: { ...apiSession({ id, role }).user } })
  return { '__Secure-next-auth.session-token': token }
}
