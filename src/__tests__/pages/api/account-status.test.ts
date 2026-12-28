import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import type { Setting, Subscription, User } from '@prisma/client'
import type { NextApiHandler } from 'next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createApiMocks } from './api-fixtures'
import { accountLookup, sessionCookies, subscriptionLookup } from './session-fixture'

const { getServerSession } = await import('@/lib/api/get-server-session')
const { authOptions } = await import('@/lib/auth')
const { default: prisma } = await import('@/lib/db')

vi.stubEnv('OPENNODE_API_KEY', 'test-api-key')
vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_dummy')
const { stripe } = await import('@/lib/stripe-server')

const apiRoot = path.resolve('src/pages/api')

// Every route that applies the account status rule, with a method it accepts.
const coveredRoutes = {
  'admin/scheduled-messages/[id].ts': 'GET',
  'admin/scheduled-messages/index.ts': 'GET',
  'approve-moderator.ts': 'POST',
  'check-requires-refresh.ts': 'GET',
  'diagnostics/status.ts': 'GET',
  'get-approved-moderators.ts': 'GET',
  'get-language-progress.ts': 'GET',
  'get-moderated-channels.ts': 'GET',
  'get-moderators.ts': 'GET',
  'hubspot/visitor-token.ts': 'GET',
  'install/[token].ts': 'GET',
  'make-dotabod-mod.ts': 'GET',
  'notable-players/[id].ts': 'GET',
  'notable-players/index.ts': 'GET',
  'notifications.ts': 'GET',
  'payment-status.ts': 'GET',
  'paypal/create-checkout.ts': 'POST',
  'settings/[setting-key].ts': 'GET',
  'settings/accounts.ts': 'GET',
  'settings/acknowledge-disable.ts': 'POST',
  'settings/disable-reasons.ts': 'GET',
  'settings/index.ts': 'GET',
  'settings/locale.ts': 'GET',
  'settings/resolve-disable.ts': 'POST',
  'setup/mod-status.ts': 'GET',
  'steam/[...ids].ts': 'GET',
  'steam/get-linked-account.ts': 'GET',
  'steam/set-primary-account.ts': 'POST',
  'steam/unlink-account.ts': 'POST',
  'steam/update-profile-data.ts': 'POST',
  'steam/validate-auth.ts': 'POST',
  'stripe/apply-gift-credit.ts': 'POST',
  'stripe/create-checkout.ts': 'POST',
  'stripe/credit-balance.ts': 'GET',
  'stripe/crypto-invoice.ts': 'POST',
  'stripe/gift-renewal.ts': 'GET',
  'stripe/holiday-offer.ts': 'GET',
  'test-gift-notification.ts': 'GET',
  'update-emote-set.ts': 'GET',
  'update-followers.ts': 'GET',
  'user/gift-subscriptions.ts': 'GET',
  'win-loss-adjustments.ts': 'POST',
} as const

// Routes that read the session without the rule.
const openRoutes = [
  'check-ban.ts',
  'manage-data.ts',
  'stripe/create-gift-checkout.ts',
  'stripe/portal.ts',
]

const managing = { isImpersonating: true, managerId: 'manager' }
const deactivate = (id: string) => {
  accountLookup.mockImplementation(
    async ({ where }) => await Promise.resolve({ bannedAt: where.id === id ? new Date() : null }),
  )
}
const read = async (cookies?: Awaited<ReturnType<typeof sessionCookies>>) => {
  const { req, res } = createApiMocks({ cookies, method: 'GET' })
  return await getServerSession(req, res, authOptions)
}
const loadRoute = async (route: string) => {
  const loaded = await vi.importActual<{ default: NextApiHandler }>(path.join(apiRoot, route))
  return loaded.default
}

// The holiday offer reads the session only during a campaign.
const campaign = {
  STRIPE_HOLIDAY_CODE: 'HOLIDAY',
  STRIPE_HOLIDAY_ENDS_AT: '2999-01-01T00:00:00Z',
  STRIPE_HOLIDAY_LABEL: 'Holiday',
  STRIPE_HOLIDAY_PROMOTION_CODE_ID: 'promo_test',
  STRIPE_HOLIDAY_STARTS_AT: '2020-01-01T00:00:00Z',
}

describe('account status', () => {
  beforeEach(() => {
    vi.stubEnv('OPENNODE_API_KEY', 'test-api-key')
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_dummy')
    for (const [name, value] of Object.entries(campaign)) {
      vi.stubEnv(name, value)
    }
    vi.spyOn(stripe.promotionCodes, 'retrieve').mockRejectedValue(new Error('No network in tests'))
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockRejectedValue(new Error('No network in tests')),
    )
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('on API sessions', () => {
    it('returns an ordinary session after one status lookup per request', async () => {
      const { req, res } = createApiMocks({ cookies: await sessionCookies('user'), method: 'GET' })

      await expect(getServerSession(req, res, authOptions)).resolves.toMatchObject({
        user: { id: 'user' },
      })
      await getServerSession(req, res, authOptions)
      expect(accountLookup).toHaveBeenCalledOnce()
    })

    it('looks the status up again on the next request', async () => {
      const cookies = await sessionCookies('user')
      await expect(read(cookies)).resolves.not.toBeNull()
      deactivate('user')
      await expect(read(cookies)).resolves.toBeNull()
    })

    it('gives an ordinary manager the channel ID', async () => {
      const cookies = await sessionCookies('channel', 'user', managing)
      await expect(read(cookies)).resolves.toMatchObject({
        user: { id: 'channel', isImpersonating: true },
      })
      expect(accountLookup).toHaveBeenCalledTimes(2)
    })

    it.each(['manager', 'channel'])('returns no session when the %s is inactive', async (id) => {
      const cookies = await sessionCookies('channel', 'user', managing)
      deactivate(id)
      await expect(read(cookies)).resolves.toBeNull()
      expect(accountLookup.mock.calls.map(([{ where }]) => where.id)).toContain(id)
    })

    it('returns no session when a managed session does not name its manager', async () => {
      const cookies = await sessionCookies('channel', 'user', { isImpersonating: true })
      await expect(read(cookies)).resolves.toBeNull()
      expect(accountLookup).not.toHaveBeenCalled()
    })

    it('skips the lookup without a session', async () => {
      await expect(read()).resolves.toBeNull()
      expect(accountLookup).not.toHaveBeenCalled()
    })

    it('fails the request when the status cannot be read', async () => {
      const cookies = await sessionCookies('user')
      accountLookup.mockRejectedValue(new Error('database unavailable'))
      await expect(read(cookies)).rejects.toThrow('database unavailable')
    })
  })

  describe('on API routes', () => {
    it('lists every route that reads the session', () => {
      const readers = readdirSync(apiRoot, { encoding: 'utf-8', recursive: true })
        .filter((file) => /\.tsx?$/u.test(file))
        .filter((file) =>
          /getServerSession|getToken/u.test(readFileSync(path.join(apiRoot, file), 'utf-8')),
        )
        .map((file) => file.replaceAll('\\', '/'))
      expect(readers.toSorted()).toStrictEqual(
        [...Object.keys(coveredRoutes), ...openRoutes].toSorted(),
      )
    })

    it.each(Object.entries(coveredRoutes))(
      '%s applies the account status rule',
      async (route, method) => {
        const handler = await loadRoute(route)
        const cookies = await sessionCookies('user', 'admin')
        deactivate('user')

        const body = { steam32Id: 1 }
        const signedOut = createApiMocks({ body, method })
        await handler(signedOut.req, signedOut.res)
        expect(accountLookup).not.toHaveBeenCalled()
        const inactive = createApiMocks({ body, cookies, method })
        await handler(inactive.req, inactive.res)

        expect(accountLookup).toHaveBeenCalledOnce()
        expect(inactive.res.statusCode).toBe(signedOut.res.statusCode)
        expect(inactive.res._getData()).toBe(signedOut.res._getData())
      },
    )

    it.each(['export', 'delete'])('still serves the account data %s', async (action) => {
      const deletion = await import('@/lib/delete-account')
      const deleteAccount = vi
        .spyOn(deletion, 'deleteAccount')
        .mockResolvedValue({ supportHistoryDeleted: true })
      const handler = await loadRoute('manage-data.ts')
      const cookies = await sessionCookies('user')
      deactivate('user')

      const { req, res } = createApiMocks({ body: { action }, cookies, method: 'POST' })
      await handler(req, res)
      expect(res.statusCode).toBe(200)
      expect(deleteAccount).toHaveBeenCalledTimes(action === 'delete' ? 1 : 0)
    })

    it('still opens the billing portal, but not while managing a channel', async () => {
      const subscriptions: {
        findFirst: () => Promise<Pick<Subscription, 'stripeCustomerId'> | null>
      } = prisma.subscription
      vi.spyOn(subscriptionLookup, 'getSubscription').mockResolvedValue(null)
      vi.spyOn(subscriptions, 'findFirst').mockResolvedValue({ stripeCustomerId: 'cus_test' })
      const sessions: { create: () => Promise<{ url: string }> } = stripe.billingPortal.sessions
      const url = 'https://billing.stripe.com/session/test'
      const create = vi.spyOn(sessions, 'create').mockResolvedValue({ url })
      const handler = await loadRoute('stripe/portal.ts')
      const open = async (cookies: Awaited<ReturnType<typeof sessionCookies>>) => {
        const { req, res } = createApiMocks({ cookies, method: 'POST' })
        await handler(req, res)
        return res
      }

      deactivate('user')
      const own = await open(await sessionCookies('user'))
      expect(own.statusCode).toBe(200)
      expect(own._getJSONData()).toStrictEqual({ url })

      const managed = await open(await sessionCookies('user', 'user', managing))
      expect(managed.statusCode).toBe(403)
      expect(create).toHaveBeenCalledOnce()
    })

    it('still answers check-ban', async () => {
      const tokens = await import('@/lib/get-twitch-tokens')
      vi.spyOn(tokens, 'getTwitchTokens').mockResolvedValue({
        accessToken: 'token',
        providerAccountId: '1',
        scope: null,
      })
      const settings: { findFirst: () => Promise<Setting | null> } = prisma.setting
      vi.spyOn(settings, 'findFirst').mockResolvedValue(null)
      vi.mocked(fetch).mockResolvedValue(Response.json({ data: [] }))
      const handler = await loadRoute('check-ban.ts')
      const cookies = await sessionCookies('user')
      deactivate('user')

      const { req, res } = createApiMocks({ cookies, method: 'GET' })
      await handler(req, res)
      expect(res.statusCode).toBe(200)
      expect(res._getJSONData()).toMatchObject({ banned: false })
    })

    it('still validates a gift checkout, which needs no account', async () => {
      const handler = await loadRoute('stripe/create-gift-checkout.ts')
      const cookies = await sessionCookies('user')
      deactivate('user')
      const { req, res } = createApiMocks({ body: {}, cookies, method: 'POST' })
      await handler(req, res)
      expect(res.statusCode).toBe(400)
    })

    it.each(['session', 'signout'])('still serves auth/%s', async (action) => {
      const handler = await loadRoute('auth/[...nextauth].ts')
      const cookies = await sessionCookies('user')
      deactivate('user')
      const { req, res } = createApiMocks({ cookies, method: 'GET', query: { nextauth: [action] } })
      await handler(req, res)
      expect(res.statusCode).toBe(200)
    })

    it.each([{ id: 'overlay' }, { username: 'streamer' }])(
      'still serves public settings for %o',
      async (query) => {
        const overlay = await import('@/lib/server/overlay-settings')
        vi.spyOn(overlay, 'readOverlaySettings').mockResolvedValue(undefined)
        const users: { findFirst: () => Promise<User | null> } = prisma.user
        vi.spyOn(users, 'findFirst').mockResolvedValue(null)
        const handler = await loadRoute('settings/index.ts')
        const cookies = await sessionCookies('user')
        deactivate('user')
        const { req, res } = createApiMocks({ cookies, method: 'GET', query })
        await handler(req, res)
        expect(accountLookup).not.toHaveBeenCalled()
        expect([200, 404]).toContain(res.statusCode)
      },
    )
  })
})
