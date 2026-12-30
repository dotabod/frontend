import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { apiRequest } from '../api-fixtures'
import {
  activeSubscription,
  apiSession,
  getServerSession,
  subscriptionLookup,
} from '../session-fixture'

const hubspot = await import('@/lib/hubspot')
const route = await import('@/app/api/hubspot/visitor-token/route')

const session = (overrides?: { isImpersonating: boolean }) =>
  apiSession({ email: 'gamer@example.com', id: 'user-1', name: 'Cool Gamer', ...overrides })

describe('GET /api/hubspot/visitor-token', () => {
  const fetchMock = vi.fn<typeof fetch>()
  const getSubscription = vi.spyOn(subscriptionLookup, 'getSubscription')
  const syncHubSpotContact = vi.spyOn(hubspot, 'syncHubSpotContact')
  const subscriptionToValue = vi.spyOn(hubspot, 'subscriptionToValue')

  beforeEach(() => {
    vi.stubEnv('HUBSPOT_PRIVATE_APP_TOKEN', 'test-token')
    vi.stubGlobal('fetch', fetchMock)
    getSubscription.mockResolvedValue(activeSubscription())
    fetchMock.mockResolvedValue(Response.json({ token: 'vtok' }))
    syncHubSpotContact.mockResolvedValue(true)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('accepts only GET, so Next answers 405 for the rest', () => {
    expect(Object.keys(route)).toStrictEqual(['GET'])
  })

  it('returns 204 for anonymous requests (no session email)', async () => {
    getServerSession.mockResolvedValue(null)
    const res = await route.GET(apiRequest('/api/hubspot/visitor-token'))
    expect(res.status).toBe(204)
    expect(syncHubSpotContact).not.toHaveBeenCalled()
  })

  it('returns 500 when the private app token is not configured', async () => {
    vi.stubEnv('HUBSPOT_PRIVATE_APP_TOKEN', '')
    getServerSession.mockResolvedValue(session())
    const res = await route.GET(apiRequest('/api/hubspot/visitor-token'))
    expect(res.status).toBe(500)
  })

  it('returns the visitor token and enriches the contact (fire-and-forget)', async () => {
    getServerSession.mockResolvedValue(session())
    const res = await route.GET(apiRequest('/api/hubspot/visitor-token'))

    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toStrictEqual({ email: 'gamer@example.com', token: 'vtok' })

    await vi.waitFor(() => {
      expect(syncHubSpotContact).toHaveBeenCalledOnce()
    })
    expect(syncHubSpotContact).toHaveBeenCalledWith('test-token', {
      email: 'gamer@example.com',
      subscription: 'pro',
      username: 'Cool Gamer',
    })
  })

  it('returns 500 and does not enrich when the token request fails', async () => {
    getServerSession.mockResolvedValue(session())
    fetchMock.mockResolvedValue(new Response(null, { status: 403, statusText: 'Forbidden' }))
    const res = await route.GET(apiRequest('/api/hubspot/visitor-token'))

    expect(res.status).toBe(500)
    expect(getSubscription).not.toHaveBeenCalled()
    expect(syncHubSpotContact).not.toHaveBeenCalled()
  })

  it('skips enrichment while impersonating but still returns the token', async () => {
    getServerSession.mockResolvedValue(session({ isImpersonating: true }))
    const res = await route.GET(apiRequest('/api/hubspot/visitor-token'))

    expect(res.status).toBe(200)
    expect(getSubscription).not.toHaveBeenCalled()
    expect(syncHubSpotContact).not.toHaveBeenCalled()
  })

  it('does not overwrite the subscription with "free" on a DB error', async () => {
    getServerSession.mockResolvedValue(session())
    getSubscription.mockRejectedValue(new Error('db down'))
    const res = await route.GET(apiRequest('/api/hubspot/visitor-token'))

    expect(res.status).toBe(200)
    await vi.waitFor(() => {
      expect(syncHubSpotContact).toHaveBeenCalledOnce()
    })
    const [[token, contact]] = syncHubSpotContact.mock.calls
    expect([token, contact]).toMatchObject([
      'test-token',
      { email: 'gamer@example.com', username: 'Cool Gamer' },
    ])
    expect(contact.subscription).toBeUndefined()
    expect(subscriptionToValue).not.toHaveBeenCalled()
  })
})
