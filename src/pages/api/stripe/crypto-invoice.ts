import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'

import { getServerSession } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'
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
  res: NextApiResponse,
) {
  try {
    let invoice = await stripe.invoices.retrieve(renewalInvoiceId)

    if (invoice.status === 'void' || invoice.status === 'uncollectible') {
      res.status(400).json({
        error: 'This invoice has been canceled. No payment is required.',
      })
      return
    }

    if (invoice.status !== 'draft' && invoice.status !== 'open') {
      res.status(400).json({
        error: `Invoice is not in a payable state. Current status: ${invoice.status}`,
      })
      return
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
        res.status(200).json({ url: existing.hostedInvoiceUrl })
        return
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

    res.status(200).json({ url })
  } catch (error) {
    reportError('Error processing crypto renewal invoice', error)
    res.status(500).json({ error: 'Failed to process invoice payment' })
  }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  // Check if crypto payments feature is enabled
  if (!featureFlags.enableCryptoPayments) {
    res.status(403).json({ error: 'Crypto payments are currently disabled' })
    return
  }

  try {
    // Get the user session
    const session = await getServerSession(req, res, authOptions)

    // Prevent impersonation for security
    if (session?.user?.isImpersonating === true) {
      res.status(403).json({ message: 'Unauthorized' })
      return
    }

    if (!session?.user || !session.user.id) {
      res.status(401).json({ error: 'Unauthorized' })
      return
    }

    // Get the user's subscription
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
      res.status(404).json({ error: 'No active subscription found' })
      return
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
      res.status(400).json({ error: 'This subscription is not paid with crypto' })
      return
    }

    // Check if this subscription was upgraded to a different plan
    const wasUpgraded = Boolean(metadata.upgradedTo)
    if (wasUpgraded) {
      const upgradedTo = z.string().safeParse(metadata.upgradedTo).data ?? 'newer'
      res.status(400).json({
        error: `This subscription has been upgraded to a ${upgradedTo} plan. Please use the newer subscription for payments.`,
      })
      return
    }

    // Get the renewal invoice ID from metadata
    const invoiceId = getRenewalInvoiceId(metadata)

    if (invoiceId === undefined) {
      res.status(404).json({ error: 'No renewal invoice found for this subscription' })
      return
    }

    await processRenewalInvoice(invoiceId, session.user.id, res)
  } catch (error) {
    reportError('Error handling crypto invoice', error)
    res.status(500).json({ error: 'Failed to process request' })
  }
}
