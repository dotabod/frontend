import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

import type { NextApiRequest, NextApiResponse } from 'next'
import { createMocks } from 'node-mocks-http'
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import prisma from '@/lib/db'
import handler from '@/pages/api/webhooks/paypal/index'

const describePostgres = process.env.RUN_PAYPAL_POSTGRES_TESTS === 'true' ? describe : describe.skip

const DAY_MS = 24 * 60 * 60 * 1000
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS)

interface Payment {
  status: string
  time: Date
}

const send = async (type: string, resource: { id: string; billing_agreement_id?: string }) => {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: 'POST' })
  const pending = handler(req, res)
  req.emit('data', JSON.stringify({ event_type: type, resource }))
  req.emit('end')
  await pending
  return res.statusCode
}

describePostgres('PayPal events that arrive together in PostgreSQL', () => {
  let paypalId = ''
  let userId = ''
  let payments: Payment[] = []
  // PayPal's answers to the first subscription lookups, which can be older than its later ones.
  let oldAnswers = 0
  let calls = 0

  const details = (paid: Payment[], status: string) => ({
    billing_info: {
      last_payment: { time: paid[0]?.time.toISOString() },
      ...(status === 'ACTIVE' && {
        next_billing_time: new Date(Date.now() + DAY_MS).toISOString(),
      }),
    },
    id: paypalId,
    status,
  })

  const reply = async (pathname: string): Promise<object> => {
    if (pathname.endsWith('/transactions')) {
      return {
        transactions: payments.map(({ status, time }) => ({
          amount_with_breakdown: { gross_amount: { value: '6.00' } },
          status,
          time: time.toISOString(),
        })),
      }
    }
    if (pathname.startsWith('/v1/billing/subscriptions/')) {
      if (oldAnswers > 0) {
        oldAnswers -= 1
        const old = details(payments.slice(1), 'ACTIVE')
        await delay(150)
        return old
      }
      return details(payments, 'CANCELLED')
    }
    if (pathname.startsWith('/v1/payments/sale/')) {
      const payment = payments[Number(pathname.split('-').at(-1))]
      return {
        amount: { currency: 'USD', total: '6.00' },
        billing_agreement_id: paypalId,
        create_time: payment?.time.toISOString(),
        state: payment?.status.toLowerCase(),
      }
    }
    return { access_token: 'token', verification_status: 'SUCCESS' }
  }

  const plan = async () =>
    await prisma.subscription.findUniqueOrThrow({
      select: { currentPeriodEnd: true, status: true },
      where: { stripeSubscriptionId: `paypal_${paypalId}` },
    })

  // A duplicate cancellation, a refund and a renewal notice, all at once.
  const sendTogether = async (refundedPayment: number) =>
    await Promise.all([
      send('PAYMENT.SALE.COMPLETED', { billing_agreement_id: paypalId, id: 'SALE-0' }),
      send('BILLING.SUBSCRIPTION.CANCELLED', { id: paypalId }),
      send('PAYMENT.SALE.REFUNDED', { id: `SALE-${refundedPayment}` }),
      send('BILLING.SUBSCRIPTION.CANCELLED', { id: paypalId }),
    ])

  beforeEach(async () => {
    vi.stubEnv('PAYPAL_API_BASE', 'https://paypal.test')
    vi.stubEnv('PAYPAL_CLIENT_ID', 'client')
    vi.stubEnv('PAYPAL_CLIENT_SECRET', 'secret')
    vi.stubEnv('PAYPAL_WEBHOOK_ID', 'webhook')
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
        const { pathname } = new URL(new Request(input, init).url)
        calls += 1
        // Uneven delays change the order in which the events finish.
        await delay((calls * 7) % 20)
        return Response.json(await reply(pathname))
      }),
    )
    const id = randomUUID()
    paypalId = `I-${id}`
    const user = await prisma.user.create({ data: { name: `test-${id}` } })
    userId = user.id
    await prisma.payPalSubscription.create({
      data: {
        lastWebhookAt: daysAgo(31),
        metadata: { priceType: 'monthly' },
        paypalSubscriptionId: paypalId,
        planId: 'P-1',
        status: 'ACTIVE',
        userId,
      },
    })
    await prisma.subscription.create({
      data: {
        currentPeriodEnd: daysAgo(1),
        status: 'ACTIVE',
        stripeSubscriptionId: `paypal_${paypalId}`,
        tier: 'PRO',
        transactionType: 'RECURRING',
        userId,
      },
    })
  })

  afterEach(async () => {
    vi.unstubAllGlobals()
    await prisma.user.deleteMany({ where: { id: userId } })
  })

  afterAll(async () => {
    await prisma.$disconnect()
  })

  test.each(Array.from({ length: 10 }, (_, run) => ({ oldAnswerCount: run % 4, run })))(
    'ends access when the renewal itself was refunded (run $run)',
    async ({ oldAnswerCount }) => {
      payments = [
        { status: 'REFUNDED', time: daysAgo(1) },
        { status: 'COMPLETED', time: daysAgo(32) },
      ]
      oldAnswers = oldAnswerCount

      await expect(sendTogether(0)).resolves.toStrictEqual([200, 200, 200, 200])
      await expect(plan()).resolves.toMatchObject({ status: 'CANCELED' })
    },
  )

  test.each(Array.from({ length: 10 }, (_, run) => ({ oldAnswerCount: run % 4, run })))(
    'keeps the renewed period when only the payment before it was refunded (run $run)',
    async ({ oldAnswerCount }) => {
      const renewedAt = daysAgo(1)
      payments = [
        { status: 'COMPLETED', time: renewedAt },
        { status: 'REFUNDED', time: daysAgo(32) },
      ]
      oldAnswers = oldAnswerCount

      await expect(sendTogether(1)).resolves.toStrictEqual([200, 200, 200, 200])
      const { currentPeriodEnd, status } = await plan()
      expect(status).toBe('ACTIVE')
      expect(Number(currentPeriodEnd)).toBeGreaterThan(Date.now())
      expect(Number(currentPeriodEnd)).toBeLessThanOrEqual(renewedAt.getTime() + 31 * DAY_MS)
    },
  )
})
