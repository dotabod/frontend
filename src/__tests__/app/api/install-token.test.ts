import type { User } from '@prisma/client'
import { getCurrentScope } from '@sentry/nextjs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'

import { apiRequest, routeContext } from './api-fixtures'
import {
  activeSubscription,
  apiSession,
  getServerSession,
  subscriptionLookup,
  subscriptions,
} from './session-fixture'

const { GET } = await import('@/app/api/install/[token]/route')
const download = async (token: string) =>
  await GET(apiRequest(`/api/install/${token}`), routeContext({ token }))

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
    getServerSession.mockResolvedValue(
      apiSession({
        id: 'user-id',
        isImpersonating: true,
      }),
    )

    const response = await download('test-token')

    expect(response.status).toBe(403)
    await expect(response.json()).resolves.toStrictEqual({ message: 'Forbidden' })
  })

  it('returns 403 when no userId is provided', async () => {
    getServerSession.mockResolvedValue(
      apiSession({
        id: '',
      }),
    )

    const response = await download('')

    expect(response.status).toBe(403)
    await expect(response.json()).resolves.toStrictEqual({ message: 'Unauthorized' })
  })

  it('returns 403 when user does not have access to the feature', async () => {
    getSubscription.mockResolvedValue(activeSubscription('FREE'))
    canAccessFeature.mockReturnValue({ hasAccess: false, requiredTier: 'PRO' })

    const response = await download('test-token')

    expect(getSubscription).toHaveBeenCalledWith('test-token')
    expect(canAccessFeature).toHaveBeenCalledWith('autoInstaller', expect.anything())
    expect(response.status).toBe(403)
    await expect(response.json()).resolves.toStrictEqual({
      error: 'This feature requires a subscription',
      requiredTier: 'PRO',
    })
  })

  it('returns 500 when database query fails', async () => {
    const mockError = new Error('Database error')
    findFirstOrThrow.mockRejectedValue(mockError)

    const response = await download('test-token')

    expect(findFirstOrThrow).toHaveBeenCalledWith({
      select: {
        name: true,
      },
      where: {
        id: 'test-token',
      },
    })
    expect(captureException.mock.calls[0][0]).toBe(mockError)
    expect(response.status).toBe(500)
    await expect(response.json()).resolves.toStrictEqual({
      error: 'Database error',
      message: 'Failed to get info',
    })
  })

  it('returns the config file when user has access', async () => {
    findFirstOrThrow.mockResolvedValue({ name: 'testuser' })

    const response = await download('test-token')

    expect(findFirstOrThrow).toHaveBeenCalledWith({
      select: {
        name: true,
      },
      where: {
        id: 'test-token',
      },
    })

    expect(response.headers.get('content-disposition')).toBe(
      'attachment; filename="gamestate_integration_dotabod-testuser.cfg"',
    )
    expect(response.headers.get('content-type')).toBe('text/plain')
    expect(response.status).toBe(200)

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
    await expect(response.text()).resolves.toBe(expectedFileContent)
  })

  it('uses token from query params over session user id', async () => {
    getServerSession.mockResolvedValue(
      apiSession({
        id: 'session-user-id',
        isImpersonating: false,
      }),
    )

    findFirstOrThrow.mockResolvedValue({ name: 'queryuser' })

    await download('query-token')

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
