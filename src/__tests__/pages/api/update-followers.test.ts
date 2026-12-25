import type { Prisma, User } from '@prisma/client'
import { getCurrentScope } from '@sentry/nextjs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'

import { createApiMocks } from './api-fixtures'
import { apiSession, getServerSession } from './session-fixture'

const tokens = await import('@/lib/get-twitch-tokens')
const { default: handler } = await import('@/pages/api/update-followers')

const request = async () => {
  const { req, res } = createApiMocks({ method: 'GET' })
  await handler(req, res)
  return res
}

describe('update-followers API', () => {
  const users: {
    update: (args: Prisma.UserUpdateArgs) => Promise<Pick<User, 'id' | 'followers'>>
  } = prisma.user
  const update = vi.spyOn(users, 'update')
  const captureException = vi.spyOn(getCurrentScope(), 'captureException')
  const fetchFollowers = vi.fn<typeof fetch>()
  const getTwitchTokens = vi.spyOn(tokens, 'getTwitchTokens')

  beforeEach(() => {
    vi.stubEnv('TWITCH_CLIENT_ID', 'mock-client-id')
    vi.stubGlobal('fetch', fetchFollowers)
    getServerSession.mockResolvedValue(apiSession())
    getTwitchTokens.mockResolvedValue({
      accessToken: 'mock-access-token',
      providerAccountId: '12345',
      scope: '',
    })
    update.mockResolvedValue({ followers: 100, id: 'user-123' })
    captureException.mockReturnValue('followers-error')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns 405 for non-GET methods', async () => {
    const { req, res } = createApiMocks({ method: 'POST' })
    await handler(req, res)
    expect(res.statusCode).toBe(405)
    expect(res._isEndCalled()).toBeTruthy()
    expect(getTwitchTokens).not.toHaveBeenCalled()
  })

  it('returns 403 when user is not authenticated', async () => {
    getServerSession.mockResolvedValue(null)
    const res = await request()
    expect(res.statusCode).toBe(403)
    expect(getTwitchTokens).not.toHaveBeenCalled()
  })

  it('returns 403 when user is impersonating', async () => {
    getServerSession.mockResolvedValue(apiSession({ isImpersonating: true }))
    const res = await request()
    expect(res.statusCode).toBe(403)
    expect(res._getJSONData()).toStrictEqual({ message: 'Forbidden' })
    expect(getTwitchTokens).not.toHaveBeenCalled()
  })

  it('successfully updates followers', async () => {
    fetchFollowers.mockResolvedValueOnce(Response.json({ total: 100 }))
    const res = await request()

    expect(res.statusCode).toBe(200)
    expect(res._getData()).toBe('Followers updated successfully')
    expect(getTwitchTokens).toHaveBeenCalledWith('user-123')
    const signal: unknown = expect.any(AbortSignal)
    expect(fetchFollowers).toHaveBeenCalledWith(
      'https://api.twitch.tv/helix/channels/followers?broadcaster_id=12345',
      {
        headers: { Authorization: 'Bearer mock-access-token', 'Client-Id': 'mock-client-id' },
        signal,
      },
    )
    const timestamp: unknown = expect.any(Date)
    expect(update.mock.calls).toStrictEqual([
      [
        {
          data: { followers: 100, updatedAt: timestamp },
          where: { id: 'user-123' },
        },
      ],
    ])
  })

  it('handles Twitch API errors gracefully', async () => {
    fetchFollowers.mockResolvedValueOnce(
      new Response(null, { status: 401, statusText: 'Unauthorized' }),
    )
    const res = await request()
    expect(res.statusCode).toBe(200)
    expect(res._getData()).toBe('Followers updated successfully')
    expect(getTwitchTokens).toHaveBeenCalledWith('user-123')
    expect(fetchFollowers).toHaveBeenCalledOnce()
    expect(captureException).toHaveBeenCalledOnce()
  })

  it('handles Twitch token errors gracefully', async () => {
    getTwitchTokens.mockResolvedValueOnce({
      error: true,
      message: 'Failed to get Twitch tokens',
      signInAgain: false,
    })
    const res = await request()
    expect(res.statusCode).toBe(200)
    expect(res._getData()).toBe('Followers updated successfully')
    expect(getTwitchTokens).toHaveBeenCalledWith('user-123')
    expect(fetchFollowers).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
  })

  it('handles unexpected errors', async () => {
    const failure = new Error('Unexpected error')
    getTwitchTokens.mockRejectedValueOnce(failure)
    const res = await request()
    expect(res.statusCode).toBe(500)
    expect(res._getData()).toBe('Failed to update followers')
    expect(captureException).toHaveBeenCalledOnce()
    expect(captureException.mock.calls[0][0]).toBe(failure)
  })
})
