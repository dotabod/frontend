import 'next/dist/server/node-environment-baseline'
import type { User } from '@prisma/client'
import type { JWT } from 'next-auth/jwt'
import type { WorkStore } from 'next/dist/server/app-render/work-async-storage.external'
import type { RequestStore } from 'next/dist/server/app-render/work-unit-async-storage.external'
import { HeadersAdapter } from 'next/dist/server/web/spec-extension/adapters/headers'
import { RequestCookiesAdapter } from 'next/dist/server/web/spec-extension/adapters/request-cookies'
import type { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { apiRequest } from '@/__tests__/app/api/api-fixtures'
import { accountLookup, sessionCookies, subscriptions } from '@/__tests__/app/api/session-fixture'
import prisma from '@/lib/db'

const { GET } = await import('@/app/api/settings/route')
const { dashboardSession } = await import('@/lib/server/dashboard-access')
const { pageDashboardSettings } = await import('@/lib/server/dashboard-settings')

const users: { findFirst: () => Promise<Partial<User> | null> } = prisma.user

const storedUser = () => ({
  Account: { providerAccountId: 'twitch-id' },
  SteamAccount: [],
  beta_tester: false,
  createdAt: new Date('2026-01-02T03:04:05.000Z'),
  locale: 'en',
  mmr: 1234,
  settings: [
    { key: 'obsServerPassword', value: 'super-secret' },
    { key: 'aegis', value: true },
  ],
  steam32Id: null,
  stream_online: true,
  subscription: [
    {
      createdAt: new Date('2026-01-02T03:04:05.000Z'),
      currentPeriodEnd: new Date('2027-01-02T03:04:05.000Z'),
      status: 'ACTIVE',
      stripeSubscriptionId: 'sub_1',
      tier: 'PRO',
      transactionType: 'RECURRING',
    },
  ],
})

// next/headers reads the request from these stores.
const renderFor = async <T>(request: NextRequest, render: () => Promise<T>) => {
  const { workAsyncStorage } =
    await import('next/dist/server/app-render/work-async-storage.external')
  const { workUnitAsyncStorage } =
    await import('next/dist/server/app-render/work-unit-async-storage.external')
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SAFETY: cookies() and headers() read only these fields.
  const work = { route: '/dashboard' } as WorkStore
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SAFETY: as above.
  const unit = {
    cookies: RequestCookiesAdapter.seal(request.cookies),
    headers: HeadersAdapter.seal(request.headers),
    phase: 'render',
    type: 'request',
  } as RequestStore
  return await workAsyncStorage.run(work, async () => await workUnitAsyncStorage.run(unit, render))
}

/** What the dashboard layout sends with a page, and what the API answers the same cookie. */
const both = async (cookies: Record<string, string>) => {
  const request = () => apiRequest('/api/settings', { cookies })
  const sent = await renderFor(request(), async () => {
    const session = await dashboardSession()
    return session ? await pageDashboardSettings(session) : undefined
  })
  const api = await GET(request())
  return { api, sent }
}

const signIn = async (claims?: Partial<JWT>) => await sessionCookies('owner-id', 'user', claims)

const password = 'super-secret'

describe('settings sent with a dashboard page', () => {
  const findFirst = vi.spyOn(users, 'findFirst')

  beforeEach(() => {
    vi.spyOn(subscriptions, 'isInGracePeriod').mockReturnValue(false)
    findFirst.mockResolvedValue(storedUser())
  })

  it('sends the owner what the API sends, OBS password included', async () => {
    const { api, sent } = await both(await signIn())

    await expect(api.text()).resolves.toBe(sent)
    expect(sent).toContain('"currentPeriodEnd":"2027-01-02T03:04:05.000Z"')
    expect(sent).toContain(password)
  })

  it.each<[string, Partial<JWT>]>([
    ['a moderator on a managed channel', { isImpersonating: true, managerId: 'manager-id' }],
    [
      'an admin impersonating a user',
      { isImpersonating: true, managerId: 'admin-id', role: 'admin' },
    ],
  ])('never sends the OBS password to %s', async (_who, claims) => {
    const { api, sent } = await both(await signIn(claims))

    await expect(api.text()).resolves.toBe(sent)
    expect(sent).toContain('aegis')
    expect(sent).not.toContain(password)
    // The query runs for the channel, not for the encrypted ID in the session.
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'owner-id' } }))
  })

  // Disabled is a setting, not an account status: the dashboard needs it to offer the way back.
  it('sends a disabled account what the API sends', async () => {
    const user = storedUser()
    user.settings.push({ key: 'commandDisable', value: true })
    findFirst.mockResolvedValue(user)

    const { api, sent } = await both(await signIn())

    await expect(api.text()).resolves.toBe(sent)
    expect(sent).toContain('{"key":"commandDisable","value":true}')
  })

  it.each([
    ['banned owner', {}],
    ['banned channel or manager', { isImpersonating: true, managerId: 'manager-id' }],
    ['managed session without a manager', { isImpersonating: true }],
  ])('sends nothing for a %s, as the API refuses it', async (_who, claims) => {
    const cookies = await signIn(claims)
    accountLookup.mockResolvedValue({ bannedAt: new Date() })

    const { api, sent } = await both(cookies)

    expect(sent).toBeUndefined()
    expect(api.status).toBe(403)
    expect(findFirst).not.toHaveBeenCalled()
  })

  // Pages refuse these accounts, so there is no page to send anything with.
  it('sends nothing to a chat-only account', async () => {
    const { sent } = await both(await sessionCookies('owner-id', 'chatter'))

    expect(sent).toBeUndefined()
    // The one query is the API's, which does answer these accounts.
    expect(findFirst).toHaveBeenCalledOnce()
  })

  it('sends null when the query fails, so the browser asks the API', async () => {
    const cookies = await signIn()
    findFirst.mockRejectedValue(new Error('database down'))

    const { sent } = await both(cookies)

    expect(sent).toBeNull()
  })

  it('sends null for a user who no longer exists', async () => {
    findFirst.mockResolvedValue(null)

    const { api, sent } = await both(await signIn())

    expect(sent).toBeNull()
    expect(api.status).toBe(404)
  })
})
