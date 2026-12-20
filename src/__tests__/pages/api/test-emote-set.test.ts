import { getCurrentScope } from '@sentry/nextjs'
import { GraphQLClient } from 'graphql-request'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { CHANGE_EMOTE_IN_SET, GET_EMOTE_SET_EMOTE_NAMES } from '@/lib/gql'
import handler from '@/pages/api/test-emote-set'

import { createApiMocks } from './api-fixtures'

const sevenTV = await import('@/lib/7tv')
const activeSet = 'active-emote-set-id'
const testEmote = { emote_id: '60ae4ec30e35477634988c18', id: activeSet, name: 'DOTABOD_TEST' }

const run = async () => {
  const { req, res } = createApiMocks({ method: 'GET' })
  await handler(req, res)
  return res
}

describe('test-emote-set API', () => {
  const createClient = vi.spyOn(sevenTV, 'create7TVClient')
  const lookup = vi.spyOn(sevenTV, 'get7TVUser')
  const request = vi.spyOn(GraphQLClient.prototype, 'request')

  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('CRON_SECRET', 'test-secret')
    vi.stubEnv('CRON_TWITCH_ID', 'test-twitch-id')
    vi.stubEnv('SEVENTV_AUTH', 'test-auth-token')
    lookup.mockResolvedValue({ emote_set: { id: activeSet }, user: { id: 'test-user-id' } })
    request.mockResolvedValue({})
  })

  it.each([{}, { authorization: 'Bearer invalid-secret' }])(
    'rejects missing or invalid authorization in production (%o)',
    async (headers) => {
      vi.stubEnv('NODE_ENV', 'production')
      vi.stubEnv('VERCEL_ENV', 'production')
      const { req, res } = createApiMocks({ headers, method: 'GET' })
      await handler(req, res)
      expect(res.statusCode).toBe(401)
      expect(res._getJSONData()).toStrictEqual({ success: false })
      expect(lookup).not.toHaveBeenCalled()
    },
  )

  it('returns 405 for non-GET methods without running a test', async () => {
    const { req, res } = createApiMocks({ method: 'POST' })
    await handler(req, res)
    expect(res.statusCode).toBe(405)
    expect(res._isEndCalled()).toBeTruthy()
    expect(createClient).not.toHaveBeenCalled()
  })

  it('returns 403 when CRON_TWITCH_ID is missing', async () => {
    vi.stubEnv('CRON_TWITCH_ID', '')
    const res = await run()
    expect(res.statusCode).toBe(403)
    expect(res._getJSONData()).toStrictEqual({ message: 'Forbidden' })
  })

  it('returns 500 when SEVENTV_AUTH is missing', async () => {
    vi.stubEnv('SEVENTV_AUTH', '')
    const res = await run()
    expect(res.statusCode).toBe(500)
    expect(res._getJSONData()).toStrictEqual({ message: 'Server configuration error' })
  })

  it('returns 500 when the user has no active emote set', async () => {
    lookup.mockResolvedValueOnce({ user: { id: 'test-user-id' } })
    const res = await run()
    expect(res.statusCode).toBe(500)
    expect(res._getJSONData()).toStrictEqual({
      error: 'No active 7TV emote set found',
      message: 'Internal server error',
    })
    expect(request).not.toHaveBeenCalled()
  })

  it('adds, verifies, and removes a test emote in the active set without creating sets', async () => {
    request.mockResolvedValueOnce({}).mockResolvedValueOnce({
      emoteSet: { emotes: [{ name: testEmote.name }] },
    })
    const res = await run()
    expect(res.statusCode).toBe(200)
    expect(res._getJSONData()).toStrictEqual({ message: 'Emote set test completed successfully' })
    expect(lookup).toHaveBeenCalledWith('test-twitch-id')
    expect(createClient).toHaveBeenCalledWith('test-auth-token')
    expect(request.mock.calls).toStrictEqual([
      [CHANGE_EMOTE_IN_SET, { action: 'ADD', ...testEmote }],
      [GET_EMOTE_SET_EMOTE_NAMES, { id: activeSet }],
      [CHANGE_EMOTE_IN_SET, { action: 'REMOVE', ...testEmote }],
    ])
  })

  it('removes a test emote left by an earlier run when the add fails', async () => {
    request.mockRejectedValueOnce(new Error('Emote already enabled'))
    const res = await run()
    expect(res.statusCode).toBe(500)
    expect(request.mock.calls).toStrictEqual([
      [CHANGE_EMOTE_IN_SET, { action: 'ADD', ...testEmote }],
      [CHANGE_EMOTE_IN_SET, { action: 'REMOVE', ...testEmote }],
    ])
  })

  it('attempts cleanup when verification fails after adding the test emote', async () => {
    request.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('Verification failed'))
    const res = await run()
    expect(res.statusCode).toBe(500)
    expect(res._getJSONData()).toStrictEqual({
      error: 'Verification failed',
      message: 'Internal server error',
    })
    expect(request).toHaveBeenLastCalledWith(CHANGE_EMOTE_IN_SET, {
      action: 'REMOVE',
      ...testEmote,
    })
  })

  it('reports a lookup error within a separate Sentry scope', async () => {
    const scope = getCurrentScope()
    const child = scope.clone()
    const clone = vi.spyOn(scope, 'clone').mockReturnValueOnce(child)
    const capture = vi.spyOn(child, 'captureException').mockReturnValue('emote-error')
    const failure = new Error('Test error')
    lookup.mockRejectedValueOnce(failure)
    const res = await run()

    expect(res.statusCode).toBe(500)
    expect(res._getJSONData()).toStrictEqual({
      error: 'Test error',
      message: 'Internal server error',
    })
    expect(capture).toHaveBeenCalledOnce()
    expect(capture.mock.calls[0][0]).toBe(failure)
    expect(clone).toHaveBeenCalledOnce()
  })
})
