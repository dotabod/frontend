import type { NowPaymentsInvoice, Prisma } from '@prisma/client'
import type Stripe from 'stripe'
import { vi } from 'vitest'

import prisma from '@/lib/db'
import { featureFlags } from '@/lib/feature-flags'
import type { CreateInvoiceParams, NowPaymentsInvoiceResponse } from '@/lib/nowpayments'
import { stripe } from '@/lib/stripe-server'

export const configureCheckout = () => {
  vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_dummy')
  vi.stubEnv('STRIPE_HOLIDAY_PROMOTION_CODE_ID', '')
  vi.stubEnv('NOWPAYMENTS_API_KEY', 'test-api-key')
  vi.stubEnv('NOWPAYMENTS_IPN_SECRET', 'test-ipn-secret')
  vi.stubEnv('NEXTAUTH_URL', 'https://dotabod.com')
  vi.stubEnv('NEXT_PUBLIC_STRIPE_PRO_ANNUAL_PRICE_ID', 'price_yr')
  vi.stubEnv('NEXT_PUBLIC_STRIPE_PRO_LIFETIME_PRICE_ID', 'price_life')
  vi.stubEnv('NEXT_PUBLIC_STRIPE_PRO_MONTHLY_PRICE_ID', 'price_mo')
  featureFlags.enableCryptoPayments = true
}

// Price IDs are captured when the subscription utilities load.
configureCheckout()
const nowPayments: {
  createNowPaymentsInvoice: (
    params: CreateInvoiceParams,
  ) => Promise<Pick<NowPaymentsInvoiceResponse, 'id' | 'invoice_url'>>
} = await import('@/lib/nowpayments')
const records: {
  create: (params: Prisma.NowPaymentsInvoiceCreateArgs) => Promise<Partial<NowPaymentsInvoice>>
  delete: (params: Prisma.NowPaymentsInvoiceDeleteArgs) => Promise<Partial<NowPaymentsInvoice>>
  findUnique: (
    params: Prisma.NowPaymentsInvoiceFindUniqueArgs,
  ) => Promise<Pick<NowPaymentsInvoice, 'hostedInvoiceUrl' | 'status'> | null>
} = prisma.nowPaymentsInvoice
const invoices: {
  finalizeInvoice: (id: string) => Promise<Partial<Stripe.Invoice>>
  retrieve: (id: string) => Promise<Partial<Stripe.Invoice>>
} = stripe.invoices

export const createInvoice = vi.spyOn(nowPayments, 'createNowPaymentsInvoice')
export const saveInvoice = vi.spyOn(records, 'create')
export const deleteInvoice = vi.spyOn(records, 'delete')
export const findInvoice = vi.spyOn(records, 'findUnique')
export const finalizeInvoice = vi.spyOn(invoices, 'finalizeInvoice')
export const retrieveInvoice = vi.spyOn(invoices, 'retrieve')
