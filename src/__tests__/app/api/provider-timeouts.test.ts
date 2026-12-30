import { once } from 'node:events'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'

import type { Prisma } from '@prisma/client'
import { getCurrentScope } from '@sentry/nextjs'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { get7TVUser } from '@/lib/7tv'
import type { RouteHandler } from '@/lib/api/request'
import prisma from '@/lib/db'
import { createNowPaymentsInvoice, getNowPaymentsPayment } from '@/lib/nowpayments'

import { apiRequest, routeContext } from './api-fixtures'
import {
  activeSubscription,
  apiSession,
  getServerSession,
  subscriptionLookup,
  subscriptions,
} from './session-fixture'

const sessions = await import('@/lib/api/get-server-session')
const { GET: checkBan } = await import('@/app/api/check-ban/route')
const { GET: languageProgress } = await import('@/app/api/get-language-progress/route')
const { GET: moderatedChannels } = await import('@/app/api/get-moderated-channels/route')
const { GET: moderators } = await import('@/app/api/get-moderators/route')
const { GET: languages } = await import('@/app/api/languages/route')
const { GET: steamProfiles } = await import('@/app/api/steam/[...ids]/route')
const { GET: updateFollowers } = await import('@/app/api/update-followers/route')
const { getModeratedChannels } = await import('@/lib/twitch-moderated-channels')

// Time runs this much faster for the limits and the provider.
const SPEEDUP = 40
type Mode = 'drop' | 'hang' | 'normal' | 'slow' | 'stall'
const failures = ['hang', 'stall', 'drop'] as const

let mode: Mode = 'normal'
let tokenMode: Mode = 'normal'

const twitchPage = {
  data: [{ user_id: '1', user_login: 'mod', user_name: 'Mod' }],
  total: 7,
}
const bodies = new Map(
  Object.entries({
    '/2/projects/1/languages/ru/progress': { data: [{ data: { translationProgress: 64 } }] },
    '/ISteamUser/GetPlayerSummaries/v0002/': { response: { players: [] } },
    '/helix/channels/followers': twitchPage,
    '/helix/moderation/banned': { data: [] },
    '/helix/moderation/channels': {
      data: [{ broadcaster_id: '9', broadcaster_login: 'c', broadcaster_name: 'C' }],
    },
    '/helix/moderation/moderators': twitchPage,
    '/v1/payment/9999': { order_id: 'in_1', payment_id: 9999, payment_status: 'confirming' },
    '/v3/gql': {
      data: {
        userByConnection: {
          connections: [{ emote_set_id: 'set', id: '1', platform: 'TWITCH' }],
          id: 'stv',
        },
      },
    },
  }),
)

const provider = createServer((request, response) => {
  request.resume()
  const { pathname } = new URL(request.url ?? '/', 'https://provider')
  const current = pathname === '/oauth2/validate' ? tokenMode : mode
  const body = JSON.stringify(bodies.get(pathname.replace('/api/v2', '/2')) ?? { data: [] })
  if (current === 'hang') {
    return
  }
  if (current === 'drop') {
    request.socket.destroy()
    return
  }
  response.setHeader('Content-Type', 'application/json')
  if (current === 'stall') {
    response.write(body.slice(0, 5))
    return
  }
  setTimeout(
    () => {
      response.end(body)
    },
    current === 'slow' ? 5000 / SPEEDUP : 0,
  )
})

const call = async (handler: RouteHandler<{ ids: string[] }>, path: string) =>
  await handler(apiRequest(path), routeContext({ ids: ['1'] }))

const error: unknown = expect.any(String)

// What each route answers when its provider fails.
const routes = [
  {
    failed: { disabled: false, error, message: 'Error' },
    handler: checkBan,
    name: 'check-ban',
    path: '/api/check-ban',
    status: 200,
  },
  {
    failed: { error },
    handler: languageProgress,
    name: 'get-language-progress',
    path: '/api/get-language-progress',
    status: 500,
  },
  {
    failed: [],
    handler: moderatedChannels,
    name: 'moderated-channels',
    path: '/api/get-moderated-channels',
    status: 200,
  },
  {
    failed: { error, message: 'Failed to get moderated channels' },
    handler: moderators,
    name: 'get-moderators',
    path: '/api/get-moderators',
    status: 200,
  },
  {
    failed: { error },
    handler: languages,
    name: 'languages',
    path: '/api/languages?languageId=ru&projectId=1',
    status: 500,
  },
  { failed: '', handler: steamProfiles, name: 'steam', path: '/api/steam/1', status: 500 },
  {
    failed: 'Followers updated successfully',
    handler: updateFollowers,
    name: 'update-followers',
    path: '/api/update-followers',
    status: 200,
  },
]

describe('reads from a provider that misbehaves', () => {
  const realFetch = globalThis.fetch
  const realTimeout = AbortSignal.timeout.bind(AbortSignal)
  const timeout = vi.spyOn(AbortSignal, 'timeout')
  const captureException = vi.spyOn(getCurrentScope(), 'captureException')
  const users: {
    findFirst: (args: Prisma.UserFindFirstArgs) => Promise<object | null>
    update: (args: Prisma.UserUpdateArgs) => Promise<object>
  } = prisma.user
  const accounts: { findMany: (args: Prisma.AccountFindManyArgs) => Promise<object[]> } =
    prisma.account
  const settings: { findFirst: (args: Prisma.SettingFindFirstArgs) => Promise<object | null> } =
    prisma.setting
  const updateUser = vi.spyOn(users, 'update')
  let origin = ''

  beforeAll(async () => {
    provider.listen(0, '127.0.0.1')
    await once(provider, 'listening')
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SAFETY: a server listening on a port has an AddressInfo address.
    origin = `http://127.0.0.1:${(provider.address() as AddressInfo).port}`
  })

  beforeEach(() => {
    mode = 'normal'
    tokenMode = 'normal'
    vi.stubEnv('NOWPAYMENTS_API_KEY', 'test-api-key')
    vi.stubGlobal('fetch', async (input: string | URL, init?: RequestInit) => {
      const { pathname, search } = new URL(input)
      return await realFetch(`${origin}${pathname}${search}`, init)
    })
    timeout.mockImplementation((ms) => realTimeout(ms / SPEEDUP))
    captureException.mockReturnValue('event')
    getServerSession.mockResolvedValue(apiSession())
    vi.spyOn(sessions, 'getServerSessionForAnyStatus').mockResolvedValue(apiSession())
    vi.spyOn(subscriptionLookup, 'getSubscription').mockResolvedValue(activeSubscription())
    vi.spyOn(subscriptions, 'canAccessFeature').mockReturnValue({
      hasAccess: true,
      requiredTier: 'PRO',
    })
    vi.spyOn(users, 'findFirst').mockResolvedValue({
      Account: { access_token: 'a', providerAccountId: '1', refresh_token: 'r' },
    })
    vi.spyOn(accounts, 'findMany').mockResolvedValue([])
    vi.spyOn(settings, 'findFirst').mockResolvedValue(null)
    updateUser.mockResolvedValue({})
  })

  afterAll(() => {
    provider.closeAllConnections()
    provider.close()
    vi.unstubAllGlobals()
  })

  describe.each(routes)('$name', ({ failed, handler, path, status }) => {
    it.each(failures)('answers as for any provider failure on a %s', async (failure) => {
      mode = failure
      const res = await call(handler, path)

      expect(res.status).toBe(status)
      const isJson = res.headers.get('Content-Type')?.startsWith('application/json') === true
      const body: unknown = isJson ? await res.json() : await res.text()
      expect(body).toStrictEqual(failed)
      expect(res.headers.get('Cache-Control')).toBeNull()
      expect(captureException).toHaveBeenCalledOnce()
      expect(updateUser).not.toHaveBeenCalled()
    })

    it('waits for a slow answer that arrives in time', async () => {
      mode = 'slow'
      const res = await call(handler, path)

      expect(res.status).toBe(200)
      expect(captureException).not.toHaveBeenCalled()
    })
  })

  // The token check reads only the status, so a stalled body does not matter to it.
  it.each(['hang', 'drop'] as const)(
    'refuses the request when the token check ends in a %s',
    async (failure) => {
      tokenMode = failure
      const res = await call(checkBan, '/api/check-ban')

      expect(res.status).toBe(403)
      expect(res.headers.get('Cache-Control')).toBeNull()
      expect(captureException).toHaveBeenCalledOnce()
    },
  )

  it.each(failures)('rejects a 7TV lookup and a payment read on a %s', async (failure) => {
    mode = failure

    await expect(get7TVUser('1')).rejects.not.toThrow('7tv user not found')
    await expect(getNowPaymentsPayment('9999')).rejects.not.toThrow('unexpected body')
  })

  it('reads a slow 7TV user and payment that arrive in time', async () => {
    mode = 'slow'

    await expect(get7TVUser('1')).resolves.toHaveProperty('user.id', 'stv')
    await expect(getNowPaymentsPayment('9999')).resolves.toHaveProperty('payment_id', 9999)
  })

  // A slow Twitch must not skip the moderator check when someone signs in to manage a channel, and
  // an aborted invoice could still have been created.
  it('sets no limit on the sign-in check or on creating an invoice', async () => {
    mode = 'hang'
    const signIn = getModeratedChannels('1', 'token')
    const invoice = createNowPaymentsInvoice({ price_amount: 6, price_currency: 'usd' })
    const outcome = await Promise.race([
      Promise.allSettled([signIn, invoice]),
      delay(20_000 / SPEEDUP, 'waiting'),
    ])

    expect(outcome).toBe('waiting')
    expect(timeout).not.toHaveBeenCalled()
    provider.closeAllConnections()
    await Promise.allSettled([signIn, invoice])
  })
})
