import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  getSubscription,
  listPayments,
  isPayPalResourceNotFound,
  PayPalApiError,
} from '@/lib/paypal'

describe(getSubscription, () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('carries the status of a failed PayPal request', async () => {
    vi.stubEnv('PAYPAL_API_BASE', 'https://paypal.test')
    vi.stubEnv('PAYPAL_CLIENT_ID', 'client')
    vi.stubEnv('PAYPAL_CLIENT_SECRET', 'secret')
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(Response.json({ access_token: 'token' }))
        .mockResolvedValueOnce(Response.json({ name: 'RESOURCE_NOT_FOUND' }, { status: 404 })),
    )

    const request = getSubscription('I-UNKNOWN')

    await expect(request).rejects.toBeInstanceOf(PayPalApiError)
    await expect(request).rejects.toMatchObject({ status: 404 })
    await expect(request).rejects.toThrow('RESOURCE_NOT_FOUND')
  })

  it("records PayPal's error codes so a missing subscription can be told apart", async () => {
    vi.stubEnv('PAYPAL_API_BASE', 'https://paypal.test')
    vi.stubEnv('PAYPAL_CLIENT_ID', 'client')
    vi.stubEnv('PAYPAL_CLIENT_SECRET', 'secret')
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(Response.json({ access_token: 'token' }))
        .mockResolvedValueOnce(
          Response.json(
            {
              details: [{ issue: 'INVALID_RESOURCE_ID' }],
              name: 'RESOURCE_NOT_FOUND',
            },
            { status: 404 },
          ),
        ),
    )

    const request = getSubscription('I-UNKNOWN')

    await expect(request).rejects.toMatchObject({
      codes: ['RESOURCE_NOT_FOUND', 'INVALID_RESOURCE_ID'],
    })
    await expect(request).rejects.toSatisfy(isPayPalResourceNotFound)
  })
})

const transaction = (time: string) => ({
  amount_with_breakdown: { gross_amount: { currency_code: 'USD', value: '6.00' } },
  status: 'COMPLETED',
  time,
})

const answer = (...pages: { links?: { href: string; rel: string }[]; total_pages?: number }[]) => {
  vi.useFakeTimers({ now: new Date('2027-01-10T12:00:00.000Z'), toFake: ['Date'] })
  vi.stubEnv('PAYPAL_API_BASE', 'https://paypal.test')
  vi.stubEnv('PAYPAL_CLIENT_ID', 'client')
  vi.stubEnv('PAYPAL_CLIENT_SECRET', 'secret')
  const urls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const { url } = new Request(input, init)
      if (url.endsWith('/v1/oauth2/token')) {
        return await Promise.resolve(Response.json({ access_token: 'token' }))
      }
      urls.push(url)
      const page = pages[urls.length - 1] ?? {}
      const day = String(urls.length).padStart(2, '0')
      return await Promise.resolve(
        Response.json({ ...page, transactions: [transaction(`2027-01-${day}T10:00:00Z`)] }),
      )
    }),
  )
  return urls
}

describe(listPayments, () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it.each([
    { priceType: 'monthly', start: '2026-11-09T12:00:00.000Z' },
    { priceType: 'annual', start: '2025-12-06T12:00:00.000Z' },
  ])('asks only for the current $priceType period', async ({ priceType, start }) => {
    const urls = answer({ total_pages: 1 })
    await listPayments('I-1', priceType)
    expect(new URL(urls[0] ?? '').searchParams.get('start_time')).toBe(start)
  })

  it('reads every page', async () => {
    const next = 'https://api-m.paypal.com/v1/billing/subscriptions/I-1/transactions?page=2'
    const urls = answer(
      { links: [{ href: next, rel: 'next' }], total_pages: 2 },
      { total_pages: 2 },
    )

    const payments = await listPayments('I-1', 'monthly')

    expect(urls[1]).toBe('https://paypal.test/v1/billing/subscriptions/I-1/transactions?page=2')
    expect(payments.map(({ paidAt }) => paidAt.toISOString())).toStrictEqual([
      '2027-01-02T10:00:00.000Z',
      '2027-01-01T10:00:00.000Z',
    ])
  })

  it('refuses to decide from part of the list', async () => {
    answer({ total_pages: 2 })

    await expect(listPayments('I-1', 'monthly')).rejects.toThrow('full payment list')
  })
})
