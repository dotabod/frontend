import type { PayPalOrder, PayPalSubscription, Prisma, Subscription } from '@prisma/client'
import { getCurrentScope } from '@sentry/nextjs'
import type { NextApiRequest, NextApiResponse } from 'next'
import { createMocks } from 'node-mocks-http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import prisma, { createNodePrismaClient } from '@/lib/db'
import { checkPaypalRefunds } from '@/lib/paypal-refund-check'
import { completeLifetimeOrder } from '@/lib/paypal-subscriptions'
import handler from '@/pages/api/webhooks/paypal/index'

const paidAt = '2026-11-01T10:00:00Z'
const paidThrough = new Date('2026-12-01T10:00:00.000Z')

type Agreement = Pick<PayPalSubscription, 'metadata' | 'payerId' | 'userId'>
type Plan = Pick<Subscription, 'currentPeriodEnd' | 'status'>
type Order = Pick<PayPalOrder, 'captureId' | 'createdAt' | 'id' | 'paypalOrderId' | 'status'>

interface FakeState {
  agreement: Agreement | null
  lifetime: Plan
  orders: Order[]
  plan: Plan
  replies: Map<string, object>
}

const tx = createNodePrismaClient()
const state: FakeState = {
  agreement: null,
  lifetime: { currentPeriodEnd: null, status: null },
  orders: [],
  plan: { currentPeriodEnd: null, status: null },
  replies: new Map(),
}

interface WebhookResource {
  billing_agreement_id?: string
  dispute_id?: string
  dispute_outcome?: {
    amount_refunded?: { currency_code: string; value: string }
    outcome_code: string
  }
  disputed_transactions?: { seller_transaction_id: string }[]
  id?: string
  links?: { href: string }[]
  sale_id?: string
}

const lifetimeOrder = (overrides: Partial<PayPalOrder> = {}): PayPalOrder => ({
  amount: 99,
  captureId: 'CAP-1',
  createdAt: new Date(paidAt),
  currency: 'usd',
  id: 'order-1',
  lastWebhookAt: null,
  metadata: {},
  payerId: null,
  paypalOrderId: 'ORDER-1',
  status: 'COMPLETED',
  updatedAt: new Date(paidAt),
  userId: 'user-1',
  ...overrides,
})

const subscriptionReply = (status: string, lastPayment = paidAt) => ({
  billing_info: {
    last_payment: { time: lastPayment },
    ...(status === 'ACTIVE' && { next_billing_time: '2026-12-01T10:00:00Z' }),
  },
  id: 'I-1',
  status,
})

const setSale = (saleState: string, time = paidAt) => {
  state.replies.set('/v1/payments/sale/SALE-1', {
    amount: { currency: 'USD', total: '6.00' },
    billing_agreement_id: 'I-1',
    create_time: time,
    state: saleState,
  })
}

const setCapture = (status: string) => {
  state.replies.set('/v2/payments/captures/CAP-1', {
    status,
    supplementary_data: { related_ids: { order_id: 'ORDER-1' } },
  })
}

const send = async (type: string, resource: WebhookResource): Promise<number> => {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: 'POST' })
  const pending = handler(req, res)
  req.emit('data', JSON.stringify({ event_type: type, resource }))
  req.emit('end')
  await pending
  return res.statusCode
}

const setPayments = (...payments: { status: string; time: string; value?: string }[]) => {
  state.replies.set('/v1/billing/subscriptions/I-1/transactions', {
    transactions: payments.map(({ value = '6.00', ...payment }) => ({
      ...payment,
      amount_with_breakdown: { gross_amount: { currency_code: 'USD', value } },
    })),
  })
}

// PayPal's answer for a canceled subscription, without the last payment.
const canceledWithoutPayment = { billing_info: {}, id: 'I-1', status: 'CANCELLED' }

const saleRefund = async () =>
  await send('PAYMENT.SALE.REFUNDED', { id: 'REFUND-1', sale_id: 'SALE-1' })
const captureRefund = async () =>
  await send('PAYMENT.CAPTURE.REFUNDED', {
    id: 'REFUND-1',
    links: [
      { href: 'https://api-m.paypal.com/v2/payments/refunds/REFUND-1' },
      { href: 'https://api-m.paypal.com/v2/payments/captures/CAP-1' },
    ],
  })
const dispute = async (transactionId: string, outcome: string, refunded?: string) =>
  await send('CUSTOMER.DISPUTE.RESOLVED', {
    dispute_id: 'PP-D-1',
    dispute_outcome: {
      outcome_code: outcome,
      ...(refunded !== undefined && {
        amount_refunded: { currency_code: 'USD', value: refunded },
      }),
    },
    disputed_transactions: [{ seller_transaction_id: transactionId }],
  })

const cancel = async () => await send('BILLING.SUBSCRIPTION.CANCELLED', { id: 'I-1' })

const setOrderStatus = (
  match: (order: Order) => boolean,
  status: Prisma.PayPalOrderUpdateInput['status'],
) => {
  Object.assign(state.orders.find(match) ?? {}, { status })
}

const stubDatabase = () => {
  vi.spyOn(prisma.subscription, 'findMany').mockResolvedValue([])
  vi.spyOn(prisma, '$transaction').mockImplementation(async (run) => await run(tx))
  vi.spyOn(tx, '$executeRaw').mockResolvedValue(0)

  const agreements: {
    findMany: (
      args: Prisma.PayPalSubscriptionFindManyArgs,
    ) => Promise<{ paypalSubscriptionId: string }[]>
    updateMany: (args: Prisma.PayPalSubscriptionUpdateManyArgs) => Promise<Prisma.BatchPayload>
    findUnique: (args: Prisma.PayPalSubscriptionFindUniqueArgs) => Promise<Agreement | null>
  } = prisma.payPalSubscription
  vi.spyOn(agreements, 'findMany').mockResolvedValue([{ paypalSubscriptionId: 'I-1' }])
  vi.spyOn(agreements, 'updateMany').mockResolvedValue({ count: 1 })
  const lockedAgreements: Pick<typeof agreements, 'findUnique'> & {
    update: (args: Prisma.PayPalSubscriptionUpdateArgs) => Promise<{ id: string }>
  } = tx.payPalSubscription
  vi.spyOn(agreements, 'findUnique').mockImplementation(
    async () => await Promise.resolve(state.agreement),
  )
  vi.spyOn(lockedAgreements, 'findUnique').mockImplementation(
    async () => await Promise.resolve(state.agreement),
  )
  vi.spyOn(lockedAgreements, 'update').mockImplementation(async ({ data }) => {
    Object.assign(state.agreement ?? {}, { metadata: data.metadata ?? state.agreement?.metadata })
    return await Promise.resolve({ id: 'agreement' })
  })

  const plans: {
    create: (args: Prisma.SubscriptionCreateArgs) => Promise<{ id: string }>
    findFirst: (args: Prisma.SubscriptionFindFirstArgs) => Promise<{ id: string } | null>
    findUnique: (args: Prisma.SubscriptionFindUniqueArgs) => Promise<Plan | null>
    updateMany: (args: Prisma.SubscriptionUpdateManyArgs) => Promise<Prisma.BatchPayload>
    upsert: (args: Prisma.SubscriptionUpsertArgs) => Promise<{ id: string }>
  } = tx.subscription
  vi.spyOn(plans, 'findUnique').mockImplementation(async () => await Promise.resolve(state.plan))
  vi.spyOn(plans, 'findFirst').mockImplementation(
    async () => await Promise.resolve(state.lifetime.status === 'ACTIVE' ? { id: 'life' } : null),
  )
  vi.spyOn(plans, 'create').mockImplementation(async ({ data }) => {
    Object.assign(state.lifetime, { status: data.status })
    return await Promise.resolve({ id: 'life' })
  })
  vi.spyOn(plans, 'upsert').mockImplementation(async ({ update }) => {
    Object.assign(state.plan, {
      currentPeriodEnd: update.currentPeriodEnd,
      status: update.status,
    })
    return await Promise.resolve({ id: 'plan' })
  })
  vi.spyOn(plans, 'updateMany').mockImplementation(async ({ data, where }) => {
    const row = where?.transactionType === 'LIFETIME' ? state.lifetime : state.plan
    // Like the query, only change a row whose status matches the filter.
    if (where?.status !== undefined && where.status !== row.status) {
      return await Promise.resolve({ count: 0 })
    }
    Object.assign(row, { status: data.status })
    return await Promise.resolve({ count: 1 })
  })

  const orders: {
    findFirst: (args: Prisma.PayPalOrderFindFirstArgs) => Promise<Order | null>
    findMany: (args: Prisma.PayPalOrderFindManyArgs) => Promise<Order[]>
    updateMany: (args: Prisma.PayPalOrderUpdateManyArgs) => Promise<Prisma.BatchPayload>
  } = prisma.payPalOrder
  vi.spyOn(orders, 'findMany').mockImplementation(async () => await Promise.resolve(state.orders))
  vi.spyOn(orders, 'updateMany').mockResolvedValue({ count: 1 })
  const lockedOrders: {
    count: () => Promise<number>
    findUnique: (args: Prisma.PayPalOrderFindUniqueArgs) => Promise<Order | null>
    update: (args: Prisma.PayPalOrderUpdateArgs) => Promise<{ id: string }>
    updateMany: (args: Prisma.PayPalOrderUpdateManyArgs) => Promise<Prisma.BatchPayload>
  } = tx.payPalOrder
  vi.spyOn(orders, 'findFirst').mockImplementation(async (args) => {
    const wanted = JSON.stringify(args.where)
    const match = ({ captureId, paypalOrderId }: Order) =>
      (captureId !== null && wanted.includes(`"${captureId}"`)) ||
      wanted.includes(`"${paypalOrderId}"`)
    return await Promise.resolve(state.orders.find(match) ?? null)
  })
  vi.spyOn(lockedOrders, 'findUnique').mockImplementation(
    async ({ where }) =>
      await Promise.resolve(
        state.orders.find(({ paypalOrderId }) => paypalOrderId === where.paypalOrderId) ?? null,
      ),
  )
  vi.spyOn(lockedOrders, 'count').mockImplementation(
    async () =>
      await Promise.resolve(state.orders.filter(({ status }) => status === 'COMPLETED').length),
  )
  vi.spyOn(lockedOrders, 'update').mockImplementation(async ({ data, where }) => {
    setOrderStatus(({ paypalOrderId }) => paypalOrderId === where.paypalOrderId, data.status)
    return await Promise.resolve({ id: 'order' })
  })
  vi.spyOn(lockedOrders, 'updateMany').mockImplementation(async ({ data, where }) => {
    setOrderStatus(({ id }) => id === where?.id, data.status)
    return await Promise.resolve({ count: 1 })
  })
}

describe('PayPal refunds and disputes', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-11-18T12:00:00.000Z'), toFake: ['Date'] })
    vi.stubEnv('PAYPAL_API_BASE', 'https://paypal.test')
    vi.stubEnv('PAYPAL_CLIENT_ID', 'client')
    vi.stubEnv('PAYPAL_CLIENT_SECRET', 'secret')
    vi.stubEnv('PAYPAL_WEBHOOK_ID', 'webhook')
    vi.spyOn(console, 'error').mockReturnValue()
    state.agreement = { metadata: { priceType: 'monthly' }, payerId: null, userId: 'user-1' }
    state.plan = { currentPeriodEnd: paidThrough, status: 'ACTIVE' }
    state.lifetime = { currentPeriodEnd: new Date('2126-11-01T10:00:00Z'), status: 'ACTIVE' }
    state.orders = [lifetimeOrder()]
    state.replies = new Map<string, object>([
      ['/v1/billing/subscriptions/I-1', subscriptionReply('ACTIVE')],
      ['/v1/notifications/verify-webhook-signature', { verification_status: 'SUCCESS' }],
      ['/v1/oauth2/token', { access_token: 'token' }],
    ])
    setPayments({ status: 'COMPLETED', time: paidAt })
    setSale('refunded')
    setCapture('REFUNDED')
    stubDatabase()
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
        const reply = state.replies.get(new URL(new Request(input, init).url).pathname)
        return await Promise.resolve(
          reply
            ? Response.json(reply)
            : Response.json({ name: 'INVALID_RESOURCE_ID' }, { status: 404 }),
        )
      }),
    )
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  describe('subscriptions', () => {
    it('ends access after a full refund, also when PayPal repeats it', async () => {
      await expect(saleRefund()).resolves.toBe(200)
      expect(state.plan.status).toBe('CANCELED')

      await expect(saleRefund()).resolves.toBe(200)
      expect(state.plan.status).toBe('CANCELED')
    })

    it('keeps access after a partial refund', async () => {
      setSale('partially_refunded')

      await expect(saleRefund()).resolves.toBe(200)
      expect(state.plan).toStrictEqual({ currentPeriodEnd: paidThrough, status: 'ACTIVE' })
    })

    it.each(['before', 'after'])(
      'ends access when the refund arrives %s the cancellation',
      async (order) => {
        state.replies.set('/v1/billing/subscriptions/I-1', subscriptionReply('CANCELLED'))
        const events = order === 'before' ? [saleRefund, cancel] : [cancel, saleRefund]

        await events[0]()
        await events[1]()
        expect(state.plan.status).toBe('CANCELED')
      },
    )

    it('does not restore access when the payment notice arrives after its refund', async () => {
      await saleRefund()
      await send('PAYMENT.SALE.COMPLETED', { billing_agreement_id: 'I-1', id: 'SALE-1' })

      expect(state.plan.status).toBe('CANCELED')
    })

    it('restores access when a later payment is made', async () => {
      await saleRefund()
      vi.setSystemTime(new Date('2026-12-01T10:05:00.000Z'))
      state.replies.set('/v1/billing/subscriptions/I-1', {
        ...subscriptionReply('ACTIVE', '2026-12-01T10:00:00Z'),
        billing_info: {
          last_payment: { time: '2026-12-01T10:00:00Z' },
          next_billing_time: '2027-01-01T10:00:00Z',
        },
      })
      await send('PAYMENT.SALE.COMPLETED', { billing_agreement_id: 'I-1', id: 'SALE-2' })

      expect(state.plan.status).toBe('ACTIVE')
    })

    it('keeps access when only an older payment is refunded', async () => {
      setSale('refunded', '2026-10-01T10:00:00Z')

      await saleRefund()
      expect(state.plan.status).toBe('ACTIVE')
    })

    it('asks PayPal to retry while the payment does not show its refund', async () => {
      setSale('completed')

      await expect(saleRefund()).resolves.toBe(500)
      expect(state.plan.status).toBe('ACTIVE')
    })

    it('waits for the dispute result when a payment is only held back', async () => {
      setSale('completed')

      await expect(send('PAYMENT.SALE.REVERSED', { id: 'SALE-1' })).resolves.toBe(200)
      expect(state.plan.status).toBe('ACTIVE')
    })

    it('accepts a refund that arrives after the account was deleted', async () => {
      state.agreement = null

      await expect(saleRefund()).resolves.toBe(200)
      expect(state.plan.status).toBe('ACTIVE')
    })
  })

  describe('a cancellation that names no last payment', () => {
    beforeEach(() => {
      state.replies.set('/v1/billing/subscriptions/I-1', canceledWithoutPayment)
    })

    it.each(['COMPLETED', 'PARTIALLY_REFUNDED', 'PENDING'])(
      'keeps the paid period when the payment list shows %s',
      async (status) => {
        setPayments({ status, time: paidAt })

        await expect(cancel()).resolves.toBe(200)
        expect(state.plan).toStrictEqual({ currentPeriodEnd: paidThrough, status: 'ACTIVE' })
      },
    )

    it.each(['REFUNDED', 'DECLINED', 'FAILED'])(
      'ends access when the payment list shows only %s',
      async (status) => {
        setPayments({ status, time: paidAt })

        await expect(cancel()).resolves.toBe(200)
        expect(state.plan.status).toBe('CANCELED')
      },
    )

    it('does not take money sent back for a payment', async () => {
      setPayments(
        { status: 'COMPLETED', time: '2026-11-10T10:00:00Z', value: '-6.00' },
        { status: 'REFUNDED', time: paidAt },
      )

      await expect(cancel()).resolves.toBe(200)
      expect(state.plan.status).toBe('CANCELED')
    })

    it('changes nothing and asks for a retry when the payment list fails', async () => {
      state.replies.delete('/v1/billing/subscriptions/I-1/transactions')
      await expect(cancel()).resolves.toBe(500)
      expect(state.plan).toStrictEqual({ currentPeriodEnd: paidThrough, status: 'ACTIVE' })
    })

    it('still ends access for a refund', async () => {
      setPayments({ status: 'REFUNDED', time: paidAt })

      await expect(saleRefund()).resolves.toBe(200)
      expect(state.plan.status).toBe('CANCELED')
    })
  })

  describe('a cancellation when PayPal lists no payments at all', () => {
    beforeEach(() => {
      state.replies.set('/v1/billing/subscriptions/I-1', canceledWithoutPayment)
      setPayments()
    })

    it('keeps the stored period, because nothing shows it was unpaid', async () => {
      await expect(cancel()).resolves.toBe(200)
      expect(state.plan).toStrictEqual({ currentPeriodEnd: paidThrough, status: 'ACTIVE' })
    })

    it('ends access once the stored period is over', async () => {
      state.plan.currentPeriodEnd = new Date('2026-11-10T10:00:00.000Z')

      await expect(cancel()).resolves.toBe(200)
      expect(state.plan.status).toBe('CANCELED')
    })

    it('still ends access for a refund', async () => {
      await expect(saleRefund()).resolves.toBe(200)
      await expect(cancel()).resolves.toBe(200)
      expect(state.plan.status).toBe('CANCELED')
    })
  })

  describe('the daily check', () => {
    const recent = '2027-01-05T10:00:00Z'

    beforeEach(() => {
      vi.setSystemTime(new Date('2027-01-10T12:00:00.000Z'))
      state.plan = { currentPeriodEnd: new Date('2027-02-05T10:00:00.000Z'), status: 'ACTIVE' }
      state.orders = [lifetimeOrder({ createdAt: new Date(recent) })]
    })

    it('only reports refunds of payments made before it started', async () => {
      const report = vi.spyOn(getCurrentScope(), 'captureMessage').mockReturnValue('event')
      setPayments({ status: 'REFUNDED', time: '2026-12-25T23:59:59Z' })
      state.orders = [lifetimeOrder({ createdAt: new Date('2026-12-25T23:59:59Z') })]

      await checkPaypalRefunds()
      expect([state.plan.status, state.lifetime.status]).toStrictEqual(['ACTIVE', 'ACTIVE'])
      expect(report).toHaveBeenCalledTimes(2)
      expect(JSON.stringify(report.mock.calls)).not.toMatch(/user-1|I-1|CAP-1|order-1/u)
    })

    it('ends access for refunds of payments made from the start on', async () => {
      setPayments({ status: 'REFUNDED', time: '2026-12-26T00:00:00Z' })
      state.orders = [lifetimeOrder({ createdAt: new Date('2026-12-26T00:00:00Z') })]

      await checkPaypalRefunds()
      expect([state.plan.status, state.lifetime.status]).toStrictEqual(['CANCELED', 'CANCELED'])
    })

    it('ends refunded access after a refund webhook that never got through', async () => {
      state.replies.delete('/v1/payments/sale/SALE-1')
      state.replies.delete('/v2/payments/captures/CAP-1')
      await expect(saleRefund()).resolves.toBe(500)
      await expect(captureRefund()).resolves.toBe(500)
      expect([state.plan.status, state.lifetime.status]).toStrictEqual(['ACTIVE', 'ACTIVE'])

      setPayments({ status: 'REFUNDED', time: recent })
      setCapture('REFUNDED')
      await checkPaypalRefunds()
      expect([state.plan.status, state.lifetime.status]).toStrictEqual(['CANCELED', 'CANCELED'])
    })

    it('leaves paid access alone in the daily check', async () => {
      setPayments(
        { status: 'REFUNDED', time: '2026-12-28T10:00:00Z' },
        { status: 'COMPLETED', time: recent },
      )
      setCapture('PARTIALLY_REFUNDED')

      await checkPaypalRefunds()
      expect([state.plan.status, state.lifetime.status]).toStrictEqual(['ACTIVE', 'ACTIVE'])
    })

    it('checks the other purchases when one lookup fails', async () => {
      state.replies.delete('/v1/billing/subscriptions/I-1/transactions')
      setCapture('REFUNDED')

      await checkPaypalRefunds()
      expect([state.plan.status, state.lifetime.status]).toStrictEqual(['ACTIVE', 'CANCELED'])
    })
  })

  describe('lost disputes', () => {
    it.each(['SALE-1', 'CAP-1'])('ends the access that %s paid for', async (transactionId) => {
      setSale('completed')

      await expect(dispute(transactionId, 'RESOLVED_BUYER_FAVOUR')).resolves.toBe(200)
      expect([state.plan.status, state.lifetime.status]).toStrictEqual(
        transactionId === 'SALE-1' ? ['CANCELED', 'ACTIVE'] : ['ACTIVE', 'CANCELED'],
      )
    })

    it.each(['RESOLVED_SELLER_FAVOUR', 'RESOLVED_WITH_PAYOUT', 'CANCELED_BY_BUYER'])(
      'keeps access on %s',
      async (outcome) => {
        await expect(dispute('SALE-1', outcome)).resolves.toBe(200)
        expect(state.plan.status).toBe('ACTIVE')
      },
    )

    it.each(['SALE-1', 'CAP-1'])('keeps access when only part of %s goes back', async (id) => {
      await expect(dispute(id, 'RESOLVED_BUYER_FAVOUR', '2.00')).resolves.toBe(200)
      expect([state.plan.status, state.lifetime.status]).toStrictEqual(['ACTIVE', 'ACTIVE'])
    })

    it('ignores a payment that did not come from this site', async () => {
      await expect(dispute('OTHER', 'RESOLVED_BUYER_FAVOUR')).resolves.toBe(200)
      expect([state.plan.status, state.lifetime.status]).toStrictEqual(['ACTIVE', 'ACTIVE'])
    })
  })

  describe('lifetime purchases', () => {
    it('ends access after a full refund, also when PayPal repeats it', async () => {
      await expect(captureRefund()).resolves.toBe(200)
      await expect(captureRefund()).resolves.toBe(200)

      expect(state.lifetime.status).toBe('CANCELED')
    })

    it('keeps access after a partial refund', async () => {
      setCapture('PARTIALLY_REFUNDED')

      await expect(captureRefund()).resolves.toBe(200)
      expect(state.lifetime.status).toBe('ACTIVE')
    })

    it('keeps access when a second lifetime purchase is still paid', async () => {
      state.orders.push(
        lifetimeOrder({ captureId: 'CAP-2', id: 'order-2', paypalOrderId: 'ORDER-2' }),
      )

      await captureRefund()
      expect(state.lifetime.status).toBe('ACTIVE')
    })

    it('never grants a purchase whose refund arrived first', async () => {
      state.lifetime = { currentPeriodEnd: null, status: null }
      const pending = lifetimeOrder({ captureId: null, status: 'CREATED' })
      state.orders = [pending]

      await captureRefund()
      await completeLifetimeOrder(pending, {
        captureId: 'CAP-1',
        orderId: 'ORDER-1',
        payerId: null,
        status: 'COMPLETED',
      })
      expect(state.lifetime.status).toBeNull()
    })
  })
})
