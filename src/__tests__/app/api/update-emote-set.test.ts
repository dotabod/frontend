import { GraphQLClient } from 'graphql-request'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CHANGE_EMOTE_IN_SET, GET_EMOTE_SET_FOR_CARD } from '@/lib/gql'
import { emotesRequired } from '@/lib/required-emotes'

import { apiRequest, routeContext } from './api-fixtures'
import {
  activeSubscription,
  apiSession,
  getServerSession,
  subscriptionLookup,
  subscriptions,
} from './session-fixture'

const sevenTV = await import('@/lib/7tv')
const { GET } = await import('@/app/api/update-emote-set/route')

const required = [
  { id: 'emote1', label: 'Emote1' },
  { id: 'emote2', label: 'Emote2' },
]
const emptySet = { emoteSet: { emotes: [] } }
const updatedSet = { emoteSet: { emotes: [{ name: 'Emote1' }, { name: 'Emote2' }] } }
const setRequest = [GET_EMOTE_SET_FOR_CARD, { id: 'active-set-123', limit: 100 }]

const run = async () => await GET(apiRequest('/api/update-emote-set'), routeContext({}))

describe('update-emote-set API', () => {
  const configured = [...emotesRequired]
  const lookup = vi.spyOn(sevenTV, 'get7TVUser')
  const request = vi.spyOn(GraphQLClient.prototype, 'request')
  const getSubscription = vi.spyOn(subscriptionLookup, 'getSubscription')
  const canAccessFeature = vi.spyOn(subscriptions, 'canAccessFeature')

  beforeEach(() => {
    vi.stubEnv('SEVENTV_AUTH', 'test-auth-token')
    emotesRequired.splice(0, emotesRequired.length, ...required)
    getServerSession.mockResolvedValue(apiSession())
    getSubscription.mockResolvedValue(activeSubscription())
    canAccessFeature.mockReturnValue({ hasAccess: true, requiredTier: 'PRO' })
    lookup.mockResolvedValue({ emote_set: { id: 'active-set-123' }, user: { id: 'stvuser-123' } })
    request.mockResolvedValue({})
  })

  afterEach(() => {
    emotesRequired.splice(0, emotesRequired.length, ...configured)
  })

  it('returns 403 when user is impersonating', async () => {
    getServerSession.mockResolvedValue(apiSession({ isImpersonating: true }))
    const res = await run()
    expect(res.status).toBe(403)
    await expect(res.json()).resolves.toStrictEqual({ message: 'Forbidden' })
    expect(lookup).not.toHaveBeenCalled()
  })

  it('returns 403 when a user is not authenticated', async () => {
    getServerSession.mockResolvedValue(null)
    const res = await run()
    expect(res.status).toBe(403)
    await expect(res.json()).resolves.toStrictEqual({ message: 'Unauthorized' })
    expect(lookup).not.toHaveBeenCalled()
  })

  it('returns 403 when a session is no longer available to the handler', async () => {
    getServerSession.mockResolvedValueOnce(apiSession()).mockResolvedValue(null)
    const res = await run()
    expect(res.status).toBe(403)
    await expect(res.json()).resolves.toStrictEqual({ message: 'Forbidden' })
    expect(lookup).not.toHaveBeenCalled()
  })

  it('returns 403 when user does not have access to auto7TV', async () => {
    getSubscription.mockResolvedValue(activeSubscription('FREE'))
    canAccessFeature.mockReturnValue({ hasAccess: false, requiredTier: 'PRO' })
    const res = await run()
    expect(res.status).toBe(403)
    await expect(res.json()).resolves.toStrictEqual({ message: 'Forbidden' })
    expect(lookup).not.toHaveBeenCalled()
  })

  it('returns 400 when Twitch ID is missing', async () => {
    getServerSession.mockResolvedValue(apiSession({ twitchId: '' }))
    const res = await run()
    expect(res.status).toBe(400)
    await expect(res.json()).resolves.toStrictEqual({ message: 'Twitch ID is required' })
  })

  it('returns 400 when no emotes are configured', async () => {
    emotesRequired.splice(0)
    const res = await run()
    expect(res.status).toBe(400)
    await expect(res.json()).resolves.toStrictEqual({ message: 'No emotes defined for addition' })
  })

  it('returns 500 when SEVENTV_AUTH is not set', async () => {
    vi.stubEnv('SEVENTV_AUTH', '')
    const res = await run()
    expect(res.status).toBe(500)
    await expect(res.json()).resolves.toStrictEqual({ message: 'Server configuration error' })
  })

  it('returns 404 when the 7TV user is not found', async () => {
    lookup.mockRejectedValueOnce(new Error('7tv user not found'))
    const res = await run()
    expect(res.status).toBe(404)
    await expect(res.json()).resolves.toMatchObject({ message: '7TV user not found' })
  })

  it('returns 400 when the 7TV user has no active emote set', async () => {
    lookup.mockResolvedValueOnce({ user: { id: 'stvuser-123' } })
    const res = await run()
    expect(res.status).toBe(400)
    await expect(res.json()).resolves.toMatchObject({ message: 'No active 7TV emote set found' })
  })

  it('returns 200 without updating when emotes are already in the set', async () => {
    request.mockResolvedValueOnce(updatedSet)
    const res = await run()
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toMatchObject({ message: 'Emote set already updated' })
    expect(request.mock.calls).toStrictEqual([setRequest])
  })

  it('adds emotes to the active set and verifies the result without reassigning sets', async () => {
    request
      .mockResolvedValueOnce(emptySet)
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce(updatedSet)
    const res = await run()
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toMatchObject({ message: 'Emote set updated successfully' })
    expect(request.mock.calls).toStrictEqual([
      setRequest,
      [
        CHANGE_EMOTE_IN_SET,
        { action: 'ADD', emote_id: 'emote1', id: 'active-set-123', name: 'Emote1' },
      ],
      [
        CHANGE_EMOTE_IN_SET,
        { action: 'ADD', emote_id: 'emote2', id: 'active-set-123', name: 'Emote2' },
      ],
      setRequest,
    ])
  })

  it('returns 403 when Dotabod is not an editor of the 7TV account', async () => {
    const error = new Error('LACKING_PRIVILEGES you are not an editor for this user')
    request
      .mockResolvedValueOnce(emptySet)
      .mockRejectedValueOnce(error)
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce(emptySet)
    const res = await run()
    expect(res.status).toBe(403)
    await expect(res.json()).resolves.toMatchObject({ missingEmotes: ['Emote1', 'Emote2'] })
  })

  it('reports missing emotes when adding fails and sends the token in the Authorization header', async () => {
    const error = new Error('Failed to add emote')
    request
      .mockResolvedValueOnce(emptySet)
      .mockRejectedValueOnce(error)
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce(emptySet)
    const res = await run()
    expect(res.status).toBe(500)
    await expect(res.json()).resolves.toMatchObject({
      message: 'Failed to add some emotes',
      missingEmotes: ['Emote1', 'Emote2'],
    })
    expect(request.mock.contexts[0]).toMatchObject({
      requestConfig: { headers: { Authorization: 'Bearer test-auth-token' } },
      url: 'https://7tv.io/v3/gql',
    })
    expect(request.mock.calls[0]).toStrictEqual(setRequest)
    expect(request.mock.calls.at(-1)).toStrictEqual(setRequest)
  })
})
