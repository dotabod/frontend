import type { matches, Prisma, Subscription, User } from '@prisma/client'
import type Stripe from 'stripe'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { cachePolicy } from '@/__tests__/utils/cache-policy'
import { loadRecipient } from '@/app/(site)/(streamer)/[username]/gift/load-recipient'
import { loadProfile } from '@/app/(site)/(streamer)/[username]/load-profile'
import { loadMatchHistory } from '@/app/(site)/(streamer)/[username]/matches/load-match-history'
import { loadHero } from '@/app/(site)/(streamer)/[username]/set/[hero-id]/load-hero'
import { loadCollection } from '@/app/(site)/(streamer)/[username]/set/load-collection'
import prisma from '@/lib/db'
import { stripe } from '@/lib/stripe-server'

import { apiRequest } from './api/api-fixtures'
import { subscriptionLookup } from './api/session-fixture'

const featured = await import('@/app/api/featured-users/route')
const settings = await import('@/app/api/settings/route')
const byUsername = await import('@/app/api/subscription/by-username/route')
const giftCheckout = await import('@/app/api/stripe/create-gift-checkout/route')

const BANNED = 'banned_streamer'
const MISSING = 'missing_streamer'

const banned = {
  Account: { providerAccountId: 'banned-channel' },
  bannedAt: new Date('2026-12-01T00:00:00.000Z'),
  cosmeticLoadouts: [
    { heroId: 2, heroName: 'Axe', items: [], updatedAt: new Date('2026-08-24T12:00:00.000Z') },
  ],
  createdAt: new Date('2025-01-01T00:00:00.000Z'),
  displayName: BANNED,
  id: 'banned-id',
  image: 'https://cdn.example/banned.png',
  mmr: 5000,
  name: BANNED,
  settings: [],
  stream_online: true,
  subscription: [],
}

// Like Postgres, this returns the banned row to any query that doesn't exclude banned users.
const includesBanned = (where: Prisma.UserWhereInput | undefined) => where?.bannedAt !== null

const users: {
  findFirst: (args: Prisma.UserFindFirstArgs) => Promise<Partial<User> | null>
  findMany: (args: Prisma.UserFindManyArgs) => Promise<Pick<User, 'image' | 'name'>[]>
} = prisma.user
const subscriptions: { findMany: () => Promise<Partial<Subscription>[]> } = prisma.subscription
const history: {
  findFirst: () => Promise<Pick<matches, 'created_at'> | null>
  findMany: () => Promise<Partial<matches>[]>
} = prisma.matches
// The client reads its key on first use, which is the line below.
vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_dummy')
const checkouts: {
  create: (
    params: Stripe.Checkout.SessionCreateParams,
  ) => Promise<Pick<Stripe.Checkout.Session, 'url'>>
} = stripe.checkout.sessions

/** What a visitor gets from a page's loader: how it ends and how long it can be shared. */
const visit = async (load: () => Promise<object>) => {
  const outcomes: object[] = []
  const policy = await cachePolicy(async () => {
    try {
      outcomes.push({ props: await load() })
    } catch (error) {
      const digest: unknown = error instanceof Error && 'digest' in error ? error.digest : error
      outcomes.push({ digest })
    }
  })
  return { outcomes, policy }
}

const answer = async (response: Response) => ({
  body: await response.text(),
  cacheControl: response.headers.get('Cache-Control'),
  status: response.status,
})

const buy = async (recipientUsername: string) =>
  await answer(
    await giftCheckout.POST(
      apiRequest('/api/stripe/create-gift-checkout', {
        body: { priceId: 'price_gift', recipientUsername },
        method: 'POST',
      }),
    ),
  )

describe('a banned streamer looks like a name that does not exist', () => {
  beforeEach(() => {
    vi.stubEnv('IS_IN_MAINTENANCE_MODE', 'false')
    vi.stubEnv('NEXT_PUBLIC_IS_IN_MAINTENANCE_MODE', 'false')
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_dummy')
    vi.spyOn(users, 'findFirst').mockImplementation(async ({ where }) => {
      const asked = JSON.stringify(where).includes(BANNED)
      return await Promise.resolve(asked && includesBanned(where) ? banned : null)
    })
    vi.spyOn(subscriptionLookup, 'getSubscription').mockResolvedValue(null)
    vi.spyOn(subscriptions, 'findMany').mockResolvedValue([])
    vi.spyOn(history, 'findFirst').mockResolvedValue(null)
    vi.spyOn(history, 'findMany').mockResolvedValue([])
    vi.mocked(vi.spyOn(prisma.matches, 'groupBy'), { deep: true, partial: true }).mockResolvedValue(
      [],
    )
  })

  it.each([
    ['profile', async (name: string) => await loadProfile(name)],
    ['gift page', async (name: string) => await loadRecipient(name)],
    ['match history', async (name: string) => await loadMatchHistory(name, {})],
    ['cosmetic collection', async (name: string) => await loadCollection(name)],
    ['hero cosmetics', async (name: string) => await loadHero(name, 2)],
  ])('on the %s', async (_page, load) => {
    const bannedVisit = await visit(async () => await load(BANNED))

    expect(bannedVisit.outcomes).toStrictEqual([{ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' }])
    expect(bannedVisit).toStrictEqual(await visit(async () => await load(MISSING)))
  })

  it.each([
    ['/api/settings', settings.GET],
    ['/api/subscription/by-username', byUsername.GET],
  ])('from %s', async (path, GET) => {
    const read = async (name: string) =>
      await answer(await GET(apiRequest(`${path}?username=${name}`)))
    const bannedAnswer = await read(BANNED)

    expect(bannedAnswer.body).not.toContain('banned')
    expect(bannedAnswer).toStrictEqual(await read(MISSING))
  })

  it('in the homepage live list', async () => {
    const live = { image: null, name: 'live_streamer' }
    vi.spyOn(users, 'findMany').mockImplementation(
      async ({ where }) =>
        await Promise.resolve(
          includesBanned(where) ? [live, { image: null, name: BANNED }] : [live],
        ),
    )

    const response = await featured.GET()

    await expect(response.json()).resolves.toStrictEqual({ topLive: [live] })
  })

  it('to someone buying a gift', async () => {
    const create = vi.spyOn(checkouts, 'create').mockResolvedValue({ url: 'https://pay.example' })
    const bannedAnswer = await buy(BANNED)

    expect(bannedAnswer.status).toBe(404)
    expect(bannedAnswer).toStrictEqual(await buy(MISSING))
    expect(create).not.toHaveBeenCalled()
  })
})
