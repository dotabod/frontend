import { getCurrentScope } from '@sentry/nextjs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { subscriptionToValue } from '@/lib/hubspot'

type ResponseStatus = (request: Request) => number

const PATCH_SUFFIX = `/objects/contacts/${encodeURIComponent('a@b.com')}?idProperty=email`
const isPatch = ({ url }: Request) => url.endsWith(PATCH_SUFFIX)

const load = async (responseStatus: ResponseStatus = () => 200) => {
  // Each test needs a fresh memoized property-creation promise.
  const { syncHubSpotContact } = await import('@/lib/hubspot')
  const captureException = vi
    .spyOn(getCurrentScope(), 'captureException')
    .mockReturnValue('test-error')
  const requests: Request[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const request = new Request(url, init)
    requests.push(request)
    const status = responseStatus(request)
    return await Promise.resolve(Response.json({}, { status }))
  })
  return { captureException, requests, syncHubSpotContact }
}

const contactRace = (retryStatus: number): ResponseStatus => {
  let missing = true
  return ({ url, method }) => {
    if (url.endsWith(PATCH_SUFFIX)) {
      const status = missing ? 404 : retryStatus
      missing = false
      return status
    }
    if (url.endsWith('/objects/contacts') && method === 'POST') {
      return 409
    }
    return 200
  }
}

describe('lib/hubspot', () => {
  describe(subscriptionToValue, () => {
    it.each([
      { expected: 'free', sub: null },
      { expected: 'free', sub: { tier: 'FREE' } },
      { expected: 'free', sub: {} },
      {
        expected: 'pro_lifetime',
        sub: { status: 'ACTIVE', tier: 'PRO', transactionType: 'LIFETIME' },
      },
      { expected: 'pro_trial', sub: { status: 'TRIALING', tier: 'PRO' } },
      { expected: 'pro_past_due', sub: { status: 'PAST_DUE', tier: 'PRO' } },
      { expected: 'pro', sub: { status: 'ACTIVE', tier: 'PRO' } },
    ])('maps $sub to $expected', ({ sub, expected }) => {
      expect(subscriptionToValue(sub)).toBe(expected)
    })

    it('maps inactive and incomplete Pro rows to free', () => {
      expect(
        subscriptionToValue({ status: 'CANCELED', tier: 'PRO', transactionType: 'LIFETIME' }),
      ).toBe('free')
      expect(subscriptionToValue({ status: 'INCOMPLETE', tier: 'PRO' })).toBe('free')
      expect(subscriptionToValue({ tier: 'PRO' })).toBe('free')
    })
  })

  describe('syncHubSpotContact', () => {
    beforeEach(() => {
      vi.resetModules()
    })

    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('creates both properties and patches the contact by email with the subscription', async () => {
      const { requests, syncHubSpotContact } = await load()

      await expect(
        syncHubSpotContact('tok', {
          email: 'a@b.com',
          subscription: 'pro',
          username: 'gamer',
        }),
      ).resolves.toBeTruthy()

      const propertyCalls = requests.filter(({ url }) => url.endsWith('/properties/contacts'))
      expect(propertyCalls).toHaveLength(2)

      const patch = requests.find(isPatch)
      expect(patch).toBeDefined()
      expect(patch?.method).toBe('PATCH')
      await expect(patch?.json()).resolves.toStrictEqual({
        properties: { dotabod_subscription: 'pro', twitch_username: 'gamer' },
      })
    })

    it('omits dotabod_subscription when no subscription value is provided', async () => {
      const { requests, syncHubSpotContact } = await load()

      await syncHubSpotContact('tok', { email: 'a@b.com', username: 'gamer' })

      const patch = requests.find(isPatch)
      await expect(patch?.json()).resolves.toStrictEqual({
        properties: { twitch_username: 'gamer' },
      })
    })

    it('treats a 409 on property creation as success and still patches', async () => {
      const { requests, syncHubSpotContact } = await load(({ url }) =>
        url.endsWith('/properties/contacts') ? 409 : 200,
      )

      await syncHubSpotContact('tok', { email: 'a@b.com', subscription: 'pro', username: 'g' })

      expect(requests.some(isPatch)).toBeTruthy()
    })

    it('falls back to creating the contact when PATCH returns 404', async () => {
      const { requests, syncHubSpotContact } = await load(({ url }) =>
        url.endsWith(PATCH_SUFFIX) ? 404 : 200,
      )

      await syncHubSpotContact('tok', { email: 'a@b.com', subscription: 'pro', username: 'gamer' })

      const create = requests.find(
        ({ url, method }) => url.endsWith('/objects/contacts') && method === 'POST',
      )
      expect(create).toBeDefined()
      await expect(create?.json()).resolves.toMatchObject({
        properties: {
          dotabod_subscription: 'pro',
          email: 'a@b.com',
          twitch_username: 'gamer',
        },
      })
    })

    it('retries the PATCH when create-POST returns 409 (race) and does not report', async () => {
      const { captureException, requests, syncHubSpotContact } = await load(contactRace(200))

      await syncHubSpotContact('tok', { email: 'a@b.com', subscription: 'pro', username: 'g' })

      expect(requests.filter(isPatch)).toHaveLength(2)
      expect(captureException).not.toHaveBeenCalled()
    })

    it('reports to Sentry when the create-409 retry PATCH also fails', async () => {
      const { captureException, requests, syncHubSpotContact } = await load(contactRace(500))

      await expect(
        syncHubSpotContact('tok', { email: 'a@b.com', subscription: 'pro', username: 'g' }),
      ).resolves.toBeFalsy()
      expect(requests.filter(isPatch)).toHaveLength(2)
      expect(captureException).toHaveBeenCalledOnce()
    })

    it('never throws and reports to Sentry when the patch fails', async () => {
      const { captureException, syncHubSpotContact } = await load(({ url }) =>
        url.endsWith(PATCH_SUFFIX) ? 500 : 200,
      )

      await expect(
        syncHubSpotContact('tok', { email: 'a@b.com', subscription: 'pro', username: 'g' }),
      ).resolves.toBeFalsy()
      expect(captureException).toHaveBeenCalledOnce()
    })

    it('reports a non-409 property-create failure without throwing or upserting', async () => {
      const { captureException, requests, syncHubSpotContact } = await load(({ url }) =>
        url.endsWith('/properties/contacts') ? 400 : 200,
      )

      await expect(
        syncHubSpotContact('tok', { email: 'a@b.com', subscription: 'pro', username: 'g' }),
      ).resolves.toBeFalsy()
      expect(captureException).toHaveBeenCalledOnce()
      expect(requests.some(({ url }) => url.endsWith('/contacts/batch/upsert'))).toBeFalsy()
    })
  })
})
