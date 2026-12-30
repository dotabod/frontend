import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { getServerSession } from '@/lib/api/get-server-session'
import prisma from '@/lib/db'
import { featureFlags } from '@/lib/feature-flags'
import { createAndStoreCryptoInvoice } from '@/lib/nowpayments-checkout'
import { reportError } from '@/lib/report-error'
import { stripe } from '@/lib/stripe-server'
import { billingMetadata } from '@/lib/stripe/utils/billing-facts'
import { getRenewalInvoiceId } from '@/lib/stripe/utils/subscription-utils'
import { CRYPTO_PRICE_IDS } from '@/utils/subscription'

const processRenewalInvoice = async function processRenewalInvoice(
  renewalInvoiceId: string,
  userId: string,
): Promise<Response> {
  try {
    let invoice = await stripe.invoices.retrieve(renewalInvoiceId)

    if (invoice.status === 'void' || invoice.status === 'uncollectible') {
      return Response.json(
        {
          error: 'This invoice has been canceled. No payment is required.',
        },
        { status: 400 },
      )
    }

    if (invoice.status !== 'draft' && invoice.status !== 'open') {
      return Response.json(
        {
          error: `Invoice is not in a payable state. Current status: ${invoice.status}`,
        },
        { status: 400 },
      )
    }

    const existing = await prisma.nowPaymentsInvoice.findUnique({
      where: { stripeInvoiceId: renewalInvoiceId },
    })
    // Reuse only when the prior NOWPayments invoice is still payable.
    // Terminal states (failed/refunded/expired) get a fresh URL.
    const REUSABLE_STATUSES = new Set([
      'waiting',
      'confirming',
      'confirmed',
      'sending',
      'partially_paid',
    ])
    if (existing) {
      if (REUSABLE_STATUSES.has(existing.status)) {
        return Response.json({ url: existing.hostedInvoiceUrl })
      }
      await prisma.nowPaymentsInvoice.delete({
        where: { stripeInvoiceId: renewalInvoiceId },
      })
    }

    if (invoice.status === 'draft') {
      invoice = await stripe.invoices.finalizeInvoice(renewalInvoiceId)
    }

    const { url } = await createAndStoreCryptoInvoice({
      metadata: { renewal: true },
      orderDescription: 'Dotabod subscription renewal',
      stripeInvoice: invoice,
      userId,
    })

    return Response.json({ url })
  } catch (error) {
    reportError('Error processing crypto renewal invoice', error)
    return Response.json({ error: 'Failed to process invoice payment' }, { status: 500 })
  }
}

export const POST = async (request: NextRequest): Promise<Response> => {
  if (!featureFlags.enableCryptoPayments) {
    return Response.json({ error: 'Crypto payments are currently disabled' }, { status: 403 })
  }

  try {
    const session = await getServerSession(request)

    // Prevent impersonation for security
    if (session?.user?.isImpersonating === true) {
      return Response.json({ message: 'Unauthorized' }, { status: 403 })
    }

    if (!session?.user || !session.user.id) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const subscription = await prisma.subscription.findFirst({
      orderBy: {
        createdAt: 'desc',
      },
      where: {
        NOT: {
          status: 'CANCELED',
        },
        userId: session.user.id,
      },
    })

    if (!subscription) {
      return Response.json({ error: 'No active subscription found' }, { status: 404 })
    }

    // Validate that the subscription was paid with crypto
    // Check the metadata for crypto payment flag or price ID
    const metadata = billingMetadata(subscription.metadata)
    const isCryptoPayment = metadata.isCryptoPayment === 'true'
    const { stripePriceId } = subscription
    const hasCryptoPriceId =
      stripePriceId !== null &&
      stripePriceId !== '' &&
      CRYPTO_PRICE_IDS.some((priceObj) =>
        [priceObj.monthly, priceObj.annual, priceObj.lifetime].includes(stripePriceId),
      )

    const isCryptoSubscription = isCryptoPayment || hasCryptoPriceId

    if (!isCryptoSubscription) {
      return Response.json({ error: 'This subscription is not paid with crypto' }, { status: 400 })
    }

    // Check if this subscription was upgraded to a different plan
    const wasUpgraded = Boolean(metadata.upgradedTo)
    if (wasUpgraded) {
      const upgradedTo = z.string().safeParse(metadata.upgradedTo).data ?? 'newer'
      return Response.json(
        {
          error: `This subscription has been upgraded to a ${upgradedTo} plan. Please use the newer subscription for payments.`,
        },
        { status: 400 },
      )
    }

    const invoiceId = getRenewalInvoiceId(metadata)

    if (invoiceId === undefined) {
      return Response.json(
        { error: 'No renewal invoice found for this subscription' },
        { status: 404 },
      )
    }

    return await processRenewalInvoice(invoiceId, session.user.id)
  } catch (error) {
    reportError('Error handling crypto invoice', error)
    return Response.json({ error: 'Failed to process request' }, { status: 500 })
  }
}
