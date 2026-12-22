import type { User } from '@prisma/client'
import { getCurrentScope } from '@sentry/nextjs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'

import { createApiMocks } from './api-fixtures'
import {
  activeSubscription,
  apiSession,
  getServerSession,
  subscriptionLookup,
  subscriptions,
} from './session-fixture'

const { default: handler } = await import('@/pages/api/install/[token]')

describe('install/[token] API', () => {
  const users: { findFirstOrThrow: () => Promise<Pick<User, 'name'>> } = prisma.user
  const findFirstOrThrow = vi.spyOn(users, 'findFirstOrThrow')
  const getSubscription = vi.spyOn(subscriptionLookup, 'getSubscription')
  const canAccessFeature = vi.spyOn(subscriptions, 'canAccessFeature')
  const captureException = vi.spyOn(getCurrentScope(), 'captureException')

  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_GSI_WEBSOCKET_URL', 'wss://test-websocket-url.com')
    getServerSession.mockResolvedValue(apiSession({ id: 'user-id' }))
    getSubscription.mockResolvedValue(activeSubscription())
    canAccessFeature.mockReturnValue({ hasAccess: true, requiredTier: 'FREE' })
    captureException.mockReturnValue('install-error')
  })

  it('returns 403 when user is impersonating', async () => {
    const { req, res } = createApiMocks({
      method: 'GET',
      query: {
        token: 'test-token',
      },
    })

    getServerSession.mockResolvedValue(
      apiSession({
        id: 'user-id',
        isImpersonating: true,
      }),
    )

    await handler(req, res)

    expect(res.statusCode).toBe(403)
    expect(res._getJSONData()).toStrictEqual({ message: 'Forbidden' })
  })

  it('returns 403 when no userId is provided', async () => {
    const { req, res } = createApiMocks({
      method: 'GET',
      query: {
        token: '',
      },
    })

    getServerSession.mockResolvedValue(
      apiSession({
        id: '',
      }),
    )

    await handler(req, res)

    expect(res.statusCode).toBe(403)
    expect(res._getJSONData()).toStrictEqual({ message: 'Unauthorized' })
  })

  it('returns 403 when user does not have access to the feature', async () => {
    const { req, res } = createApiMocks({
      method: 'GET',
      query: {
        token: 'test-token',
      },
    })

    getSubscription.mockResolvedValue(activeSubscription('FREE'))
    canAccessFeature.mockReturnValue({ hasAccess: false, requiredTier: 'PRO' })

    await handler(req, res)

    expect(getSubscription).toHaveBeenCalledWith('test-token')
    expect(canAccessFeature).toHaveBeenCalledWith('autoInstaller', expect.anything())
    expect(res.statusCode).toBe(403)
    expect(res._getJSONData()).toStrictEqual({
      error: 'This feature requires a subscription',
      requiredTier: 'PRO',
    })
  })

  it('returns 500 when database query fails', async () => {
    const { req, res } = createApiMocks({
      method: 'GET',
      query: {
        token: 'test-token',
      },
    })

    const mockError = new Error('Database error')
    findFirstOrThrow.mockRejectedValue(mockError)

    await handler(req, res)

    expect(findFirstOrThrow).toHaveBeenCalledWith({
      select: {
        name: true,
      },
      where: {
        id: 'test-token',
      },
    })
    expect(captureException.mock.calls[0][0]).toBe(mockError)
    expect(res.statusCode).toBe(500)
    expect(res._getJSONData()).toStrictEqual({
      error: 'Database error',
      message: 'Failed to get info',
    })
  })

  it('returns the config file when user has access', async () => {
    const { req, res } = createApiMocks({
      method: 'GET',
      query: {
        token: 'test-token',
      },
    })

    findFirstOrThrow.mockResolvedValue({ name: 'testuser' })

    await handler(req, res)

    expect(findFirstOrThrow).toHaveBeenCalledWith({
      select: {
        name: true,
      },
      where: {
        id: 'test-token',
      },
    })

    expect(res.getHeader('content-disposition')).toBe(
      'attachment; filename="gamestate_integration_dotabod-testuser.cfg"',
    )
    expect(res.getHeader('content-type')).toBe('text/plain')
    expect(res.statusCode).toBe(200)

    const expectedFileContent = `"Dotabod Configuration"
{
  "uri" "wss://test-websocket-url.com"
  "timeout" "5.0"
  "buffer" "0.5"
  "throttle" "0.5"
  "heartbeat" "30.0"
  "data"
  {
    "abilities" "1"
    "buildings" "1"
    "events" "1"
    "hero" "1"
    "items" "1"
    "map" "1"
    "player" "1"
    "provider" "1"
    "wearables" "1"
  }
  "auth"
  {
    "token" "test-token"
  }
}
`
    expect(res._getData()).toBe(expectedFileContent)
  })

  it('uses token from query params over session user id', async () => {
    const { req, res } = createApiMocks({
      method: 'GET',
      query: {
        token: 'query-token',
      },
    })

    getServerSession.mockResolvedValue(
      apiSession({
        id: 'session-user-id',
        isImpersonating: false,
      }),
    )

    findFirstOrThrow.mockResolvedValue({ name: 'queryuser' })

    await handler(req, res)

    expect(getSubscription).toHaveBeenCalledWith('query-token')
    expect(findFirstOrThrow).toHaveBeenCalledWith({
      select: {
        name: true,
      },
      where: {
        id: 'query-token',
      },
    })
  })
})
