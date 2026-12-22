import type { Prisma, User } from '@prisma/client'
import { Stripe } from 'stripe'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'
import { deleteAccount } from '@/lib/delete-account'
import { stripe } from '@/lib/stripe-server'

vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_fixture')

type StripeObject = Pick<Stripe.Subscription, 'id'>

const user = {
  PayPalSubscription: [
    { paypalSubscriptionId: 'I-LIVE', status: 'ACTIVE' },
    { paypalSubscriptionId: 'I-OLD', status: 'CANCELLED' },
  ],
  email: 'gamer@example.com',
  subscription: [
    { stripeCustomerId: 'cus_1', stripeSubscriptionId: 'sub_1' },
    { stripeCustomerId: 'cus_1', stripeSubscriptionId: 'crypto_opennode_in_1' },
    { stripeCustomerId: null, stripeSubscriptionId: 'paypal_I-LIVE' },
  ],
}
const missing = new Stripe.errors.StripeInvalidRequestError({
  code: 'resource_missing',
  message: 'No such subscription',
  type: 'invalid_request_error',
})

describe(deleteAccount, () => {
  const users: {
    findUniqueOrThrow: (args: Prisma.UserFindUniqueOrThrowArgs) => Promise<Pick<User, 'email'>>
  } = prisma.user
  const database: {
    $transaction: (
      queries: Prisma.PrismaPromise<Prisma.BatchPayload>[],
    ) => Promise<Prisma.BatchPayload[]>
  } = prisma
  const cancel = vi.fn<(id: string) => Promise<StripeObject>>()
  const del = vi.fn<(id: string) => Promise<StripeObject>>()
  const steps: string[] = []
  const failures = new Map<string, Response>()

  beforeEach(() => {
    steps.length = 0
    failures.clear()
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_fixture')
    vi.stubEnv('PAYPAL_API_BASE', 'https://paypal.test')
    vi.stubEnv('PAYPAL_CLIENT_ID', 'client')
    vi.stubEnv('PAYPAL_CLIENT_SECRET', 'secret')
    vi.stubEnv('HUBSPOT_PRIVATE_APP_TOKEN', 'hubspot')
    vi.spyOn(users, 'findUniqueOrThrow').mockResolvedValue(user)
    vi.spyOn(database, '$transaction').mockImplementation(async () => {
      steps.push('database')
      return await Promise.resolve([])
    })
    cancel.mockResolvedValue({ id: 'sub_1' })
    del.mockResolvedValue({ id: 'cus_1' })
    const { customers, subscriptions } = stripe
    const canceler: { cancel: (id: string) => Promise<StripeObject> } = subscriptions
    const deleter: { del: (id: string) => Promise<StripeObject> } = customers
    vi.spyOn(canceler, 'cancel').mockImplementation(async (id) => {
      steps.push(`stripe cancel ${id}`)
      return await cancel(id)
    })
    vi.spyOn(deleter, 'del').mockImplementation(async (id) => {
      steps.push(`stripe delete ${id}`)
      return await del(id)
    })
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
        const { method, url } = new Request(input, init)
        const { pathname } = new URL(url)
        if (pathname === '/v1/oauth2/token') {
          return await Promise.resolve(Response.json({ access_token: 'token' }))
        }
        steps.push(`${method} ${pathname}`)
        return await Promise.resolve(failures.get(pathname) ?? Response.json({ id: '42' }))
      }),
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('stops live billing, deletes the account, then erases the support contact', async () => {
    await expect(deleteAccount('user-1')).resolves.toStrictEqual({ supportHistoryDeleted: true })
    expect(steps).toStrictEqual([
      'POST /v1/billing/subscriptions/I-LIVE/cancel',
      'stripe cancel sub_1',
      'stripe delete cus_1',
      'database',
      'GET /crm/v3/objects/contacts/gamer%40example.com',
      'POST /crm/v3/objects/contacts/gdpr-delete',
    ])
  })

  it('keeps the account when PayPal could not be canceled', async () => {
    failures.set(
      '/v1/billing/subscriptions/I-LIVE/cancel',
      Response.json({ name: 'INTERNAL_SERVER_ERROR' }, { status: 500 }),
    )
    await expect(deleteAccount('user-1')).rejects.toThrow('PayPal POST')
    expect(steps).not.toContain('database')
  })

  it('keeps the account when Stripe could not be canceled', async () => {
    cancel.mockRejectedValue(new Error('Stripe is down'))
    await expect(deleteAccount('user-1')).rejects.toThrow('Stripe is down')
    expect(steps).not.toContain('database')
  })

  it('finishes when an earlier attempt already ended the billing', async () => {
    failures.set(
      '/v1/billing/subscriptions/I-LIVE/cancel',
      Response.json(
        { details: [{ issue: 'SUBSCRIPTION_STATUS_INVALID' }], name: 'UNPROCESSABLE_ENTITY' },
        { status: 422 },
      ),
    )
    cancel.mockRejectedValue(missing)
    del.mockRejectedValue(missing)
    await expect(deleteAccount('user-1')).resolves.toStrictEqual({ supportHistoryDeleted: true })
    expect(steps).toContain('database')
  })

  it('reports support history that HubSpot did not erase', async () => {
    failures.set(
      '/crm/v3/objects/contacts/gdpr-delete',
      Response.json({ category: 'MISSING_SCOPES' }, { status: 403 }),
    )
    await expect(deleteAccount('user-1')).resolves.toStrictEqual({ supportHistoryDeleted: false })
    expect(steps).toContain('database')
  })

  it('never sends an unknown email to the erase endpoint, which would block it for good', async () => {
    failures.set('/crm/v3/objects/contacts/gamer%40example.com', Response.json({}, { status: 404 }))
    await expect(deleteAccount('user-1')).resolves.toStrictEqual({ supportHistoryDeleted: true })
    expect(steps).not.toContain('POST /crm/v3/objects/contacts/gdpr-delete')
  })
})
