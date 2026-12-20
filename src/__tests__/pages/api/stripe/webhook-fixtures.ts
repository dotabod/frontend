import { randomUUID } from 'node:crypto'

import type { Prisma } from '@prisma/client'
import { Stripe } from 'stripe'
import { vi } from 'vitest'

import prisma from '@/lib/db'
import handler from '@/pages/api/stripe/webhook'

import { createApiMocks } from '../api-fixtures'

const client = new Stripe('sk_test_dummy')
const secret = randomUUID()

export const configureWebhook = () => {
  vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_dummy')
  vi.stubEnv('STRIPE_WEBHOOK_SECRET', secret)
  vi.stubEnv('VERCEL_ENV', 'production')
}

const signatureFor = (payload: string) =>
  client.webhooks.generateTestHeaderString({ payload, secret })

const eventBody = (type: Stripe.Event.Type, object: Prisma.InputJsonObject) =>
  JSON.stringify({
    created: 1_750_000_000,
    data: { object },
    id: 'evt_fixture',
    livemode: false,
    object: 'event',
    type,
  })

export const stripeEvent = (type: Stripe.Event.Type, object: Prisma.InputJsonObject) => {
  const payload = eventBody(type, object)
  return client.webhooks.constructEvent(payload, signatureFor(payload), secret)
}

// The route consumes an unparsed byte stream, as Stripe signs the exact body.
export const postBody = async (payload: string, signature = signatureFor(payload)) => {
  const { req, res } = createApiMocks({
    headers: { 'stripe-signature': signature },
    method: 'POST',
  })
  const handled = handler(req, res)
  req.emit('data', Buffer.from(payload))
  req.emit('end')
  await handled
  return res
}

export const postEvent = async (type: Stripe.Event.Type, object: Prisma.InputJsonObject) =>
  await postBody(eventBody(type, object))

export const webhookTransaction = () => {
  const transaction = vi.spyOn(prisma, '$transaction')
  const findReceipt = vi.spyOn(prisma.webhookEvent, 'findUnique')
  const saveReceipt = vi.spyOn(prisma.webhookEvent, 'create')
  const receipt = {
    billingFacts: null,
    eventType: 'checkout.session.completed',
    id: 'receipt-1',
    processedAt: new Date('2026-09-09T12:00:00Z'),
    stripeEventId: 'evt_fixture',
  }
  transaction.mockImplementation(async (operation) => await operation(prisma))
  findReceipt.mockResolvedValue(null)
  saveReceipt.mockResolvedValue(receipt)
  return { findReceipt, receipt, saveReceipt, transaction }
}
