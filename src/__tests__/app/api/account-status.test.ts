// Next's request scope needs AsyncLocalStorage on globalThis before any of its modules load.
import 'next/dist/server/node-environment-baseline'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import type { Setting, Subscription, User } from '@prisma/client'
import { workAsyncStorage } from 'next/dist/server/app-render/work-async-storage.external'
import type { WorkStore } from 'next/dist/server/app-render/work-async-storage.external'
import { workUnitAsyncStorage } from 'next/dist/server/app-render/work-unit-async-storage.external'
import { createRequestStoreForAPI } from 'next/dist/server/async-storage/request-store'
import type { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { RouteHandler } from '@/lib/api/request'

import { apiRequest, routeContext } from './api-fixtures'
import { accountLookup, sessionCookies, subscriptionLookup } from './session-fixture'

const { getServerSession } = await import('@/lib/api/get-server-session')
const { default: prisma } = await import('@/lib/db')

vi.stubEnv('OPENNODE_API_KEY', 'test-api-key')
vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_dummy')
const { stripe } = await import('@/lib/stripe-server')

const apiRoot = path.resolve('src/app/api')

// Every route that applies the account status rule, with a method it accepts.
const coveredRoutes = {
  'admin/scheduled-messages/[id]': 'GET',
  'admin/scheduled-messages': 'GET',
  'approve-moderator': 'POST',
  'check-requires-refresh': 'GET',
  'diagnostics/status': 'GET',
  'get-approved-moderators': 'GET',
  'get-language-progress': 'GET',
  'get-moderated-channels': 'GET',
  'get-moderators': 'GET',
  'hubspot/visitor-token': 'GET',
  'install/[token]': 'GET',
  'make-dotabod-mod': 'GET',
  'notable-players/[id]': 'GET',
  'notable-players': 'GET',
  notifications: 'GET',
  'payment-status': 'GET',
  'paypal/create-checkout': 'POST',
  'settings/[setting-key]': 'GET',
  'settings/accounts': 'GET',
  'settings/acknowledge-disable': 'POST',
  'settings/disable-reasons': 'GET',
  settings: 'GET',
  'settings/locale': 'GET',
  'settings/resolve-disable': 'POST',
  'setup/mod-status': 'GET',
  'steam/[...ids]': 'GET',
  'steam/get-linked-account': 'GET',
  'steam/set-primary-account': 'POST',
  'steam/unlink-account': 'POST',
  'steam/update-profile-data': 'POST',
  'steam/validate-auth': 'POST',
  'stripe/apply-gift-credit': 'POST',
  'stripe/create-checkout': 'POST',
  'stripe/credit-balance': 'GET',
  'stripe/crypto-invoice': 'POST',
  'stripe/gift-renewal': 'GET',
  'stripe/holiday-offer': 'GET',
  'test-gift-notification': 'GET',
  'update-emote-set': 'GET',
  'update-followers': 'GET',
  'user/gift-subscriptions': 'GET',
  'win-loss-adjustments': 'POST',
} as const

// Routes that read the session without the rule.
const openRoutes = ['check-ban', 'manage-data', 'stripe/create-gift-checkout', 'stripe/portal']

const managing = { isImpersonating: true, managerId: 'manager' }
const deactivate = (id: string) => {
  accountLookup.mockImplementation(
    async ({ where }) => await Promise.resolve({ bannedAt: where.id === id ? new Date() : null }),
  )
}
const read = async (cookies?: Awaited<ReturnType<typeof sessionCookies>>) =>
  await getServerSession(apiRequest('/api/settings', { cookies }))
const loadRoute = async (route: string, method: 'GET' | 'POST') => {
  const loaded = await vi.importActual<Partial<Record<string, RouteHandler>>>(
    path.join(apiRoot, route, 'route.ts'),
  )
  const handler = loaded[method]
  if (!handler) {
    throw new Error(`${route} does not export ${method}`)
  }
  return handler
}

// next-auth reads the cookies and headers from Next's request scope.
const inRequestScope = async (request: NextRequest, run: () => Promise<Response>) => {
  const store = createRequestStoreForAPI(
    request,
    request.nextUrl,
    { expirationsByCacheKind: new Map(), tags: [] },
    undefined,
    undefined,
    undefined,
  )
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SAFETY: cookies() and headers() read only the route and optional flags.
  const work = { route: request.nextUrl.pathname } as WorkStore
  return await workAsyncStorage.run(work, async () => await workUnitAsyncStorage.run(store, run))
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
      const request = apiRequest('/api/settings', { cookies: await sessionCookies('user') })

      await expect(getServerSession(request)).resolves.toMatchObject({
        user: { id: 'user' },
      })
      await getServerSession(request)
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
        .filter((file) => path.basename(file) === 'route.ts')
        .filter((file) =>
          /getServerSession|getToken|readSession/u.test(
            readFileSync(path.join(apiRoot, file), 'utf-8'),
          ),
        )
        .map((file) => path.dirname(file).replaceAll('\\', '/'))
      expect(readers.toSorted()).toStrictEqual(
        [...Object.keys(coveredRoutes), ...openRoutes].toSorted(),
      )
    })

    it.each(Object.entries(coveredRoutes))(
      '%s applies the account status rule',
      async (route, method) => {
        const handler = await loadRoute(route, method)
        const cookies = await sessionCookies('user', 'admin')
        deactivate('user')

        const body = method === 'POST' ? { steam32Id: 1 } : undefined
        const signedOut = await handler(
          apiRequest(`/api/${route}`, { body, method }),
          routeContext({}),
        )
        expect(accountLookup).not.toHaveBeenCalled()
        const inactive = await handler(
          apiRequest(`/api/${route}`, { body, cookies, method }),
          routeContext({}),
        )

        expect(accountLookup).toHaveBeenCalledOnce()
        expect(inactive.status).toBe(signedOut.status)
        await expect(inactive.text()).resolves.toBe(await signedOut.text())
      },
    )

    it.each(['export', 'delete'])('still serves the account data %s', async (action) => {
      const deletion = await import('@/lib/delete-account')
      const deleteAccount = vi
        .spyOn(deletion, 'deleteAccount')
        .mockResolvedValue({ supportHistoryDeleted: true })
      const handler = await loadRoute('manage-data', 'POST')
      const cookies = await sessionCookies('user')
      deactivate('user')

      const request = apiRequest('/api/manage-data', { body: { action }, cookies, method: 'POST' })
      const res = await handler(request, routeContext({}))
      expect(res.status).toBe(200)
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
      const handler = await loadRoute('stripe/portal', 'POST')
      const open = async (cookies: Awaited<ReturnType<typeof sessionCookies>>) =>
        await handler(
          apiRequest('/api/stripe/portal', { cookies, method: 'POST' }),
          routeContext({}),
        )

      deactivate('user')
      const own = await open(await sessionCookies('user'))
      expect(own.status).toBe(200)
      await expect(own.json()).resolves.toStrictEqual({ url })

      const managed = await open(await sessionCookies('user', 'user', managing))
      expect(managed.status).toBe(403)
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
      const handler = await loadRoute('check-ban', 'GET')
      const cookies = await sessionCookies('user')
      deactivate('user')

      const res = await handler(apiRequest('/api/check-ban', { cookies }), routeContext({}))
      expect(res.status).toBe(200)
      await expect(res.json()).resolves.toMatchObject({ banned: false })
    })

    it('still validates a gift checkout, which needs no account', async () => {
      const handler = await loadRoute('stripe/create-gift-checkout', 'POST')
      const cookies = await sessionCookies('user')
      deactivate('user')
      const request = apiRequest('/api/stripe/create-gift-checkout', {
        body: {},
        cookies,
        method: 'POST',
      })
      const res = await handler(request, routeContext({}))
      expect(res.status).toBe(400)
    })

    it.each(['session', 'signout'])('still serves auth/%s', async (action) => {
      const handler = await loadRoute('auth/[...nextauth]', 'GET')
      const cookies = await sessionCookies('user')
      deactivate('user')
      const request = apiRequest(`/api/auth/${action}`, { cookies })
      const context = routeContext({ nextauth: [action] })
      const res = await inRequestScope(request, async () => await handler(request, context))
      expect(res.status).toBe(200)
    })

    it.each<Record<string, string>>([{ id: 'overlay' }, { username: 'streamer' }])(
      'still serves public settings for %o',
      async (query) => {
        const overlay = await import('@/lib/server/overlay-settings')
        vi.spyOn(overlay, 'readOverlaySettings').mockResolvedValue(undefined)
        const users: { findFirst: () => Promise<User | null> } = prisma.user
        vi.spyOn(users, 'findFirst').mockResolvedValue(null)
        const handler = await loadRoute('settings', 'GET')
        const cookies = await sessionCookies('user')
        deactivate('user')
        const url = `/api/settings?${new URLSearchParams(query).toString()}`
        const res = await handler(apiRequest(url, { cookies }), routeContext({}))
        expect(accountLookup).not.toHaveBeenCalled()
        expect([200, 404]).toContain(res.status)
      },
    )
  })
})
