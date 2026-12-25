import type { PayPalSubscription, Prisma, Subscription } from '@prisma/client'
import type { NextApiRequest, NextApiResponse } from 'next'
import { createMocks } from 'node-mocks-http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import prisma, { createNodePrismaClient } from '@/lib/db'
import handler from '@/pages/api/webhooks/paypal/index'

const now = new Date('2026-11-18T12:00:00.000Z')
const paidThrough = new Date('2026-12-01T10:00:00.000Z')

interface PayPalDetails {
  billing_info?: { last_payment?: { time: string }; next_billing_time?: string }
  id: string
  status: string
}

const canceled: PayPalDetails = {
  billing_info: { last_payment: { time: '2026-11-01T10:00:00Z' } },
  id: 'I-1',
  status: 'CANCELLED',
}

const record: Pick<PayPalSubscription, 'metadata' | 'payerId' | 'userId'> = {
  metadata: { priceType: 'monthly' },
  payerId: null,
  userId: 'user-1',
}
type StoredPlan = Pick<Subscription, 'currentPeriodEnd' | 'status'>

const send = async (type: string, details: PayPalDetails) => {
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const { pathname } = new URL(new Request(input, init).url)
      const replies = new Map<string, object>([
        ['/v1/billing/subscriptions/I-1', details],
        [
          '/v1/billing/subscriptions/I-1/transactions',
          {
            transactions: details.billing_info?.last_payment
              ? []
              : [
                  {
                    amount_with_breakdown: { gross_amount: { value: '6.00' } },
                    status: 'DECLINED',
                    time: '2026-11-01T10:00:00Z',
                  },
                ],
          },
        ],
        ['/v1/notifications/verify-webhook-signature', { verification_status: 'SUCCESS' }],
        ['/v1/oauth2/token', { access_token: 'token' }],
      ])
      return await Promise.resolve(Response.json(replies.get(pathname)))
    }),
  )
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: 'POST' })
  const pending = handler(req, res)
  req.emit('data', JSON.stringify({ event_type: type, resource: { id: 'I-1' } }))
  req.emit('end')
  await pending
  expect(res.statusCode).toBe(200)
}

describe('PayPal cancellation webhook', () => {
  const tx = createNodePrismaClient()
  const agreements: {
    findUnique: (args: Prisma.PayPalSubscriptionFindUniqueArgs) => Promise<typeof record | null>
  } = prisma.payPalSubscription
  const lockedAgreements: typeof agreements = tx.payPalSubscription
  const agreementWrites: {
    update: (args: Prisma.PayPalSubscriptionUpdateArgs) => Promise<Pick<PayPalSubscription, 'id'>>
    updateMany: (args: Prisma.PayPalSubscriptionUpdateManyArgs) => Promise<Prisma.BatchPayload>
  } = tx.payPalSubscription
  const plans: {
    findUnique: (args: Prisma.SubscriptionFindUniqueArgs) => Promise<StoredPlan | null>
    updateMany: (args: Prisma.SubscriptionUpdateManyArgs) => Promise<Prisma.BatchPayload>
    upsert: (args: Prisma.SubscriptionUpsertArgs) => Promise<Pick<Subscription, 'id'>>
  } = tx.subscription
  const findAgreement = vi.spyOn(agreements, 'findUnique')
  const findPlan = vi.spyOn(plans, 'findUnique')
  const upsert = vi.spyOn(plans, 'upsert')
  const updateMany = vi.spyOn(plans, 'updateMany')

  // A synced plan is upserted. An ended one is only updated.
  const saved = () => upsert.mock.calls[0]?.[0].update ?? updateMany.mock.calls[0]?.[0].data

  beforeEach(() => {
    vi.useFakeTimers({ now, toFake: ['Date'] })
    vi.stubEnv('PAYPAL_API_BASE', 'https://paypal.test')
    vi.stubEnv('PAYPAL_CLIENT_ID', 'client')
    vi.stubEnv('PAYPAL_CLIENT_SECRET', 'secret')
    vi.stubEnv('PAYPAL_WEBHOOK_ID', 'webhook')
    vi.spyOn(prisma, '$transaction').mockImplementation(async (run) => await run(tx))
    vi.spyOn(tx, '$executeRaw').mockResolvedValue(0)
    vi.spyOn(lockedAgreements, 'findUnique').mockResolvedValue(record)
    vi.spyOn(agreementWrites, 'update').mockResolvedValue({ id: 'agreement' })
    vi.spyOn(agreementWrites, 'updateMany').mockResolvedValue({ count: 1 })
    findAgreement.mockResolvedValue(record)
    findPlan.mockResolvedValue({ currentPeriodEnd: paidThrough, status: 'ACTIVE' })
    upsert.mockResolvedValue({ id: 'plan' })
    updateMany.mockResolvedValue({ count: 1 })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it.each(['BILLING.SUBSCRIPTION.CANCELLED', 'BILLING.SUBSCRIPTION.UPDATED'])(
    'keeps Pro until the end of the paid period on %s',
    async (type) => {
      await send(type, canceled)

      expect(saved()).toMatchObject({
        cancelAtPeriodEnd: true,
        currentPeriodEnd: paidThrough,
        status: 'ACTIVE',
      })
    },
  )

  it('counts from the last payment when a renewal was never saved here', async () => {
    findPlan.mockResolvedValue({
      currentPeriodEnd: new Date('2026-11-01T09:00:00.000Z'),
      status: 'ACTIVE',
    })
    await send('BILLING.SUBSCRIPTION.CANCELLED', canceled)

    expect(saved()).toMatchObject({ currentPeriodEnd: paidThrough, status: 'ACTIVE' })
  })

  it.each([
    { details: { ...canceled, billing_info: {} }, reason: 'nothing was ever paid' },
    {
      details: {
        ...canceled,
        billing_info: { last_payment: { time: '2026-10-01T10:00:00Z' } },
      },
      reason: 'the latest period was not paid',
    },
  ])('ends Pro at once when $reason', async ({ details }) => {
    await send('BILLING.SUBSCRIPTION.CANCELLED', details)

    expect(saved()).toMatchObject({ status: 'CANCELED' })
  })

  it('does not bring back a plan that already ended', async () => {
    findPlan.mockResolvedValue({ currentPeriodEnd: paidThrough, status: 'CANCELED' })
    await send('BILLING.SUBSCRIPTION.CANCELLED', canceled)

    expect(saved()).toMatchObject({ status: 'CANCELED' })
  })

  it('changes nothing after the account was deleted', async () => {
    findAgreement.mockResolvedValue(null)
    await send('BILLING.SUBSCRIPTION.CANCELLED', canceled)

    expect(upsert).not.toHaveBeenCalled()
  })

  it('still ends an expired subscription at once', async () => {
    await send('BILLING.SUBSCRIPTION.EXPIRED', { ...canceled, status: 'EXPIRED' })

    expect(saved()).toMatchObject({ status: 'CANCELED' })
  })
})
