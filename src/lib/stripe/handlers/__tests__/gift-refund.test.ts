import type { GiftTransaction, Prisma } from '@prisma/client'
import type { Stripe } from 'stripe'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { stripeEvent } from '@/__tests__/pages/api/stripe/webhook-fixtures'
import { createNodePrismaClient } from '@/lib/db'
import { stripe } from '@/lib/stripe-server'
import { handleChargeRefunded } from '@/lib/stripe/handlers/charge-events'

interface BalanceEntry {
  amount: number
  metadata: Stripe.Metadata | null
}

const gift: Pick<
  GiftTransaction,
  'amount' | 'currency' | 'giftSubscriptionId' | 'id' | 'metadata'
> = { amount: 600, currency: 'usd', giftSubscriptionId: 'gift-sub', id: 'gift-1', metadata: {} }

const refund = (refunded: number): Stripe.Charge => {
  const event = stripeEvent('charge.refunded', {
    amount: 1000,
    amount_refunded: refunded,
    customer: 'cus_buyer',
    id: 'ch_gift',
    metadata: {},
    object: 'charge',
    payment_intent: 'pi_gift',
    refunded: refunded === 1000,
  })
  if (event.type !== 'charge.refunded') {
    throw new Error('fixture must be a charge.refunded event')
  }
  return event.data.object
}

describe('gift refunds', () => {
  const tx = createNodePrismaClient()
  const entries: BalanceEntry[] = []
  const taken = () => entries.map(({ amount }) => amount)
  const gifts: {
    findFirst: (args: Prisma.GiftTransactionFindFirstArgs) => Promise<typeof gift | null>
    update: (args: Prisma.GiftTransactionUpdateArgs) => Promise<{ id: string }>
  } = tx.giftTransaction
  const findGift = vi.spyOn(gifts, 'findFirst')
  const cancelGift = vi.spyOn(tx.subscription, 'updateMany')

  beforeEach(() => {
    entries.length = 0
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_dummy')
    vi.spyOn(console, 'log').mockReturnValue()
    vi.spyOn(tx, '$executeRaw').mockResolvedValue(0)
    findGift.mockResolvedValue(gift)
    cancelGift.mockResolvedValue({ count: 1 })
    vi.spyOn(gifts, 'update').mockResolvedValue({ id: gift.id })
    const users: {
      findUnique: (
        args: Prisma.UserFindUniqueArgs,
      ) => Promise<{ id: string; subscription?: { stripeCustomerId: string }[] } | null>
    } = tx.user
    vi.spyOn(users, 'findUnique').mockResolvedValue({
      id: 'user-1',
      subscription: [{ stripeCustomerId: 'cus_recipient' }],
    })
    const sessions: {
      list: (
        params: Stripe.Checkout.SessionListParams,
      ) => Promise<{ data: Pick<Stripe.Checkout.Session, 'id' | 'metadata'>[] }>
    } = stripe.checkout.sessions
    vi.spyOn(sessions, 'list').mockResolvedValue({
      data: [
        {
          id: 'cs_gift',
          metadata: {
            giftQuantity: '1',
            giftType: 'monthly',
            isGift: 'true',
            recipientUserId: 'user-1',
          },
        },
      ],
    })
    const balances: {
      createBalanceTransaction: (
        customer: string,
        params: Stripe.CustomerCreateBalanceTransactionParams,
      ) => Promise<{ id: string }>
      listBalanceTransactions: (
        customer: string,
        params: Stripe.CustomerListBalanceTransactionsParams,
      ) => AsyncIterable<BalanceEntry>
    } = stripe.customers
    vi.spyOn(balances, 'createBalanceTransaction').mockImplementation(
      async (_customer, { amount, metadata }) => {
        // Stripe stores every metadata value as text and drops empty ones.
        const stored: Stripe.Metadata = {}
        for (const [key, value] of Object.entries(metadata === '' ? {} : (metadata ?? {}))) {
          if (value !== null) {
            stored[key] = String(value)
          }
        }
        entries.push({ amount, metadata: stored })
        return await Promise.resolve({ id: `cbtxn_${entries.length}` })
      },
    )
    vi.spyOn(balances, 'listBalanceTransactions').mockImplementation(async function* list() {
      yield { amount: 250, metadata: { isRefund: 'true', originalTransactionId: 'another-gift' } }
      yield* await Promise.resolve([...entries])
    })
  })

  it('takes back only the newly refunded part each time', async () => {
    await expect(handleChargeRefunded(refund(500), tx)).resolves.toBeTruthy()
    expect(cancelGift).not.toHaveBeenCalled()
    await expect(handleChargeRefunded(refund(1000), tx)).resolves.toBeTruthy()

    expect(taken()).toStrictEqual([300, 300])
    expect(cancelGift).toHaveBeenCalledOnce()
  })

  it('takes nothing more when a refund is repeated or arrives late', async () => {
    await handleChargeRefunded(refund(1000), tx)
    await handleChargeRefunded(refund(1000), tx)
    await handleChargeRefunded(refund(500), tx)

    expect(taken()).toStrictEqual([600])
  })

  it('does the same for a gift without a stored transaction', async () => {
    vi.stubEnv('MONTHLY_SUBSCRIPTION_PRICE_CENTS', '600')
    findGift.mockResolvedValue(null)

    await handleChargeRefunded(refund(500), tx)
    await handleChargeRefunded(refund(1000), tx)

    expect(taken()).toStrictEqual([300, 300])
  })
})
