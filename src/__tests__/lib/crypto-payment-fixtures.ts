import type { Prisma, Subscription } from '@prisma/client'
import type Stripe from 'stripe'
import { vi } from 'vitest'

import prisma, { createNodePrismaClient } from '@/lib/db'
import { stripe } from '@/lib/stripe-server'

const invoiceEvents = await import('@/lib/stripe/handlers/invoice-events')

type PaymentInvoice = Pick<Stripe.Invoice, 'id' | 'status'> &
  Partial<Pick<Stripe.Invoice, 'customer' | 'metadata'>>

export const mockInvoicePayment = () => {
  vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_fixture')
  const invoices: {
    pay: (
      id: string,
      params: Stripe.InvoicePayParams,
      options: Stripe.RequestOptions,
    ) => Promise<PaymentInvoice>
    retrieve: (id: string) => Promise<PaymentInvoice>
  } = stripe.invoices
  const subscriptions: {
    findFirst: (args: Prisma.SubscriptionFindFirstArgs) => Promise<Pick<Subscription, 'id'> | null>
  } = prisma.subscription

  // Use a distinct client to check the handler receives the transaction client.
  const tx = createNodePrismaClient()
  const transaction = vi
    .spyOn(prisma, '$transaction')
    .mockImplementation(async (run) => await run(tx))
  const handleInvoiceEvent = vi.spyOn(invoiceEvents, 'handleInvoiceEvent').mockResolvedValue(true)
  const findFirst = vi.spyOn(subscriptions, 'findFirst').mockResolvedValue({ id: 'sub_1' })
  const retrieve = vi
    .spyOn(invoices, 'retrieve')
    .mockRejectedValue(new Error('Unexpected invoice lookup'))
  const pay = vi.spyOn(invoices, 'pay').mockRejectedValue(new Error('Unexpected invoice payment'))

  return { findFirst, handleInvoiceEvent, pay, retrieve, transaction, tx }
}
