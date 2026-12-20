import type { GiftTransaction, Notification, Prisma, Subscription, User } from '@prisma/client'
import type Stripe from 'stripe'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'
import { stripe } from '@/lib/stripe-server'
import { CustomerService } from '@/lib/stripe/services/customer-service'

import { configureWebhook, postEvent, webhookTransaction } from './webhook-fixtures'

const credits = await import('@/lib/stripe/services/gift-credit-service')

const gift = async (giftDuration: string, amount: number, quantity = 1) =>
  await postEvent('checkout.session.completed', {
    amount_total: amount,
    currency: 'usd',
    id: 'cs_gift',
    metadata: {
      giftDuration,
      giftMessage: 'Good luck!',
      giftQuantity: String(quantity),
      giftSenderName: 'Test Gifter',
      isGift: 'true',
      recipientUserId: 'user-123',
    },
  })

describe('gift checkout webhook', () => {
  configureWebhook()
  const sessions: {
    listLineItems: (
      session: string,
      params: Stripe.Checkout.SessionListLineItemsParams,
    ) => Promise<{ data: Pick<Stripe.LineItem, 'quantity'>[] }>
  } = stripe.checkout.sessions
  const customers: {
    createBalanceTransaction: (
      id: string,
      params: Stripe.CustomerCreateBalanceTransactionParams,
    ) => Promise<Pick<Stripe.CustomerBalanceTransaction, 'id'>>
  } = stripe.customers
  const users: {
    findUnique: (args: Prisma.UserFindUniqueArgs) => Promise<Pick<User, 'id'> | null>
  } = prisma.user
  const gifts: {
    create: (
      args: Prisma.GiftTransactionCreateArgs,
    ) => Promise<Pick<GiftTransaction, 'giftSubscriptionId'>>
  } = prisma.giftTransaction
  const notifications: {
    create: (args: Prisma.NotificationCreateArgs) => Promise<Pick<Notification, 'id'>>
  } = prisma.notification
  const subscriptions: {
    findFirst: (args: Prisma.SubscriptionFindFirstArgs) => Promise<Pick<Subscription, 'id'> | null>
  } = prisma.subscription

  const lineItems = vi.spyOn(sessions, 'listLineItems')
  const recipient = vi.spyOn(users, 'findUnique')
  const customer = vi.spyOn(CustomerService.prototype, 'ensureCustomer')
  const credit = vi.spyOn(customers, 'createBalanceTransaction')
  const saveGift = vi.spyOn(gifts, 'create')
  const notify = vi.spyOn(notifications, 'create')
  const existing = vi.spyOn(subscriptions, 'findFirst')
  const applyCredit = vi.spyOn(credits, 'applyGiftCredit')

  beforeEach(() => {
    configureWebhook()
    webhookTransaction()
    lineItems.mockResolvedValue({ data: [{ quantity: 1 }] })
    recipient.mockResolvedValue({ id: 'user-123' })
    customer.mockResolvedValue('cus_gift')
    credit.mockResolvedValue({ id: 'cbtxn_gift' })
    saveGift.mockResolvedValue({ giftSubscriptionId: 'gift-1' })
    notify.mockResolvedValue({ id: 'notification-1' })
    existing.mockResolvedValue(null)
    applyCredit.mockResolvedValue({ kind: 'already-active' })
  })

  it.each([
    ['monthly', 600, 'RECURRING'],
    ['annual', 5700, 'RECURRING'],
    ['lifetime', 9900, 'LIFETIME'],
  ] as const)(
    'credits the recipient and records a %s gift',
    async (giftType, amount, transactionType) => {
      const res = await gift(giftType, amount)
      expect(res.statusCode).toBe(200)
      expect(credit.mock.calls).toMatchObject([
        [
          'cus_gift',
          {
            amount: -amount,
            currency: 'usd',
            metadata: { checkoutSessionId: 'cs_gift', giftType, recipientId: 'user-123' },
          },
        ],
      ])
      expect(saveGift.mock.calls[0][0].data).toMatchObject({
        amount,
        currency: 'usd',
        giftQuantity: 1,
        giftSubscription: {
          create: {
            giftMessage: 'Good luck!',
            senderName: 'Test Gifter',
            subscription: {
              create: {
                isGift: true,
                status: 'ACTIVE',
                stripeCustomerId: 'cus_gift',
                transactionType,
                userId: 'user-123',
              },
            },
          },
        },
        giftType,
        recipientId: 'user-123',
      })
      expect(notify).toHaveBeenCalledExactlyOnceWith({
        data: {
          giftSubscriptionId: 'gift-1',
          isRead: false,
          type: 'GIFT_SUBSCRIPTION',
          userId: 'user-123',
        },
      })
      expect(applyCredit.mock.calls[0][0]).toStrictEqual({
        stripeCustomerId: 'cus_gift',
        userId: 'user-123',
      })
    },
  )

  it('uses the quantity at checkout even if it differs from the initial metadata', async () => {
    lineItems.mockResolvedValueOnce({ data: [{ quantity: 3 }] })
    const res = await gift('monthly', 1800)
    expect(res.statusCode).toBe(200)
    expect(lineItems).toHaveBeenCalledExactlyOnceWith('cs_gift', { limit: 1 })
    expect(credit.mock.calls[0][1]).toMatchObject({
      amount: -1800,
      metadata: { giftQuantity: '3' },
    })
    expect(saveGift.mock.calls[0][0].data).toMatchObject({ amount: 1800, giftQuantity: 3 })
  })

  it('uses the metadata quantity if the line items cannot be fetched', async () => {
    lineItems.mockRejectedValueOnce(new Error('Unavailable'))
    const res = await gift('annual', 11_400, 2)
    expect(res.statusCode).toBe(200)
    expect(credit.mock.calls[0][1].amount).toBe(-11_400)
    expect(saveGift.mock.calls[0][0].data.giftQuantity).toBe(2)
  })

  it('leaves the balance for the next renewal when the recipient already subscribes', async () => {
    existing.mockResolvedValue({ id: 'sub-existing' })
    const res = await gift('monthly', 600)
    expect(res.statusCode).toBe(200)
    expect(existing).toHaveBeenCalledExactlyOnceWith({
      where: { isGift: false, status: { in: ['ACTIVE', 'TRIALING'] }, userId: 'user-123' },
    })
    expect(credit).toHaveBeenCalledOnce()
    expect(applyCredit).not.toHaveBeenCalled()
  })

  it('rejects missing recipient metadata before looking up line items or issuing credit', async () => {
    const res = await postEvent('checkout.session.completed', {
      id: 'cs_incomplete',
      metadata: { isGift: 'true' },
    })
    expect(res.statusCode).toBe(500)
    expect(lineItems).not.toHaveBeenCalled()
    expect(credit).not.toHaveBeenCalled()
    expect(saveGift).not.toHaveBeenCalled()
  })
})
