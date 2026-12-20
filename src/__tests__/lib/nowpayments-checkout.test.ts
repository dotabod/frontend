import { Prisma } from '@prisma/client'
import type { NowPaymentsInvoice } from '@prisma/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'
import type { NowPaymentsInvoiceResponse } from '@/lib/nowpayments'
import { createAndStoreCryptoInvoice } from '@/lib/nowpayments-checkout'

const invoiceResponse = (invoice: Pick<NowPaymentsInvoiceResponse, 'id' | 'invoice_url'>) =>
  Response.json(invoice)

const stripeInvoice = {
  amount_remaining: 1300,
  currency: 'usd',
  customer: 'cus_1',
  id: 'in_1',
}

describe(createAndStoreCryptoInvoice, () => {
  const invoices: {
    create: (args: Prisma.NowPaymentsInvoiceCreateArgs) => Promise<Partial<NowPaymentsInvoice>>
    findUnique: (
      args: Prisma.NowPaymentsInvoiceFindUniqueArgs,
    ) => Promise<Pick<NowPaymentsInvoice, 'hostedInvoiceUrl' | 'nowPaymentsId'> | null>
  } = prisma.nowPaymentsInvoice
  const create = vi.spyOn(invoices, 'create')
  const findUnique = vi.spyOn(invoices, 'findUnique')
  const fetchInvoice = vi.fn<typeof fetch>()

  beforeEach(() => {
    vi.stubEnv('NOWPAYMENTS_API_KEY', 'test-api-key')
    vi.stubEnv('NOWPAYMENTS_IPN_SECRET', 'test-ipn-secret')
    vi.stubEnv('NEXTAUTH_URL', 'https://dotabod.com')
    vi.stubGlobal('fetch', fetchInvoice)
    create.mockResolvedValue({})
    findUnique.mockResolvedValue(null)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('creates a NOWPayments invoice and writes a DB row', async () => {
    fetchInvoice.mockResolvedValue(
      invoiceResponse({
        id: 7777,
        invoice_url: 'https://nowpayments.io/payment/?iid=fresh',
      }),
    )

    const result = await createAndStoreCryptoInvoice({
      orderDescription: 'Dotabod monthly subscription',
      stripeInvoice,
      userId: 'user_1',
    })

    expect(result).toStrictEqual({
      nowPaymentsId: '7777',
      url: 'https://nowpayments.io/payment/?iid=fresh',
    })
    expect(fetchInvoice).toHaveBeenCalledExactlyOnceWith(
      'https://api.nowpayments.io/v1/invoice',
      expect.objectContaining({ method: 'POST' }),
    )
    const [[url, init]] = fetchInvoice.mock.calls
    await expect(new Request(url, init).json()).resolves.toMatchObject({
      ipn_callback_url: 'https://dotabod.com/api/webhooks/nowpayments',
      order_description: 'Dotabod monthly subscription',
      order_id: 'in_1',
      price_amount: 13,
      price_currency: 'usd',
    })
    expect(create).toHaveBeenCalledExactlyOnceWith({
      data: {
        hostedInvoiceUrl: result.url,
        metadata: Prisma.DbNull,
        nowPaymentsId: '7777',
        priceAmount: 13,
        priceCurrency: 'usd',
        status: 'waiting',
        stripeCustomerId: 'cus_1',
        stripeInvoiceId: 'in_1',
        userId: 'user_1',
      },
    })
  })

  it('throws when the Stripe invoice has no balance due', async () => {
    await expect(
      createAndStoreCryptoInvoice({
        orderDescription: 'test',
        stripeInvoice: { ...stripeInvoice, amount_remaining: 0 },
        userId: 'user_1',
      }),
    ).rejects.toThrow(/no balance due/u)
    expect(fetchInvoice).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
  })

  it('returns the existing invoice URL when a race causes a P2002 unique conflict', async () => {
    fetchInvoice.mockResolvedValue(
      invoiceResponse({
        id: 8888,
        invoice_url: 'https://nowpayments.io/payment/?iid=loser',
      }),
    )
    const conflict = new Prisma.PrismaClientKnownRequestError('Unique violation', {
      clientVersion: 'test',
      code: 'P2002',
    })
    create.mockRejectedValue(conflict)
    findUnique.mockResolvedValue({
      hostedInvoiceUrl: 'https://nowpayments.io/payment/?iid=winner',
      nowPaymentsId: '7777',
    })

    const result = await createAndStoreCryptoInvoice({
      orderDescription: 'test',
      stripeInvoice,
      userId: 'user_1',
    })

    expect(result).toStrictEqual({
      nowPaymentsId: '7777',
      url: 'https://nowpayments.io/payment/?iid=winner',
    })
  })

  it('rethrows non-conflict errors from prisma.create', async () => {
    fetchInvoice.mockResolvedValue(
      invoiceResponse({
        id: 9999,
        invoice_url: 'https://nowpayments.io/payment/?iid=z',
      }),
    )
    create.mockRejectedValue(new Error('db down'))

    await expect(
      createAndStoreCryptoInvoice({
        orderDescription: 'test',
        stripeInvoice,
        userId: 'user_1',
      }),
    ).rejects.toThrow(/db down/u)
  })
})
