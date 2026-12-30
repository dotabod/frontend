import type Stripe from 'stripe'
import { z } from 'zod'

import { readQuery } from '@/lib/api/request'
import type { RouteHandler } from '@/lib/api/request'
import prisma from '@/lib/db'
import { buildCheckoutUrl, createOpenNodeCharge } from '@/lib/opennode'
import { verifyPaylinkToken } from '@/lib/paylink'
import { reportError } from '@/lib/report-error'
import { stripe } from '@/lib/stripe-server'
import { normalizeStripeId } from '@/lib/stripe/utils/billing-facts'

const redirect = (location: string) =>
  new Response(null, { headers: { Location: location }, status: 307 })

const createCharge = async function createCharge(
  invoice: Stripe.Invoice,
  invoiceId: string,
): Promise<Response> {
  // Create new OpenNode charge
  const amount = (invoice.amount_remaining || 0) / 100
  const currency = (invoice.currency || 'usd').toUpperCase()

  const opendodtacharge = {
    amount,
    // Configure based on treasury policy
    auto_settle: false,
    callback_url: `${process.env.NEXTAUTH_URL ?? 'https://dotabod.com'}/api/webhooks/opennode`,
    currency,
    customer_email: invoice.customer_email ?? undefined,
    description: `Invoice ${invoice.number ?? invoice.id}`,
    metadata: {
      customer_id: invoice.customer,
      stripe_invoice_id: invoice.id,
      user_id: invoice.metadata?.userId,
    },
    notif_email: invoice.customer_email ?? undefined,
    success_url: `${process.env.NEXTAUTH_URL ?? 'https://dotabod.com'}/dashboard/billing?payment=processing&crypto=true&invoice=${invoiceId}`,
    // 1 hour expiration,
    ttl: 60,
  }
  const charge = await createOpenNodeCharge(opendodtacharge)

  // Store charge mapping
  const opennodeData = {
    amount,
    currency,
    hostedCheckoutUrl: charge.hosted_checkout_url,
    metadata: {
      ...charge.metadata,
      openNodeAmount: charge.amount,
      openNodeCurrency: charge.currency,
    },
    openNodeChargeId: charge.id,
    status: charge.status,
    stripeCustomerId: z.string().parse(normalizeStripeId(invoice.customer)),
    stripeInvoiceId: invoice.id ?? '',
    userId: invoice.metadata?.userId ?? '',
  }

  await prisma.openNodeCharge.create({
    data: opennodeData,
  })

  // Redirect to OpenNode checkout
  const checkoutUrl = buildCheckoutUrl(charge.id, charge.hosted_checkout_url)
  return redirect(checkoutUrl)
}

// oxlint-disable-next-line react-doctor/nextjs-no-side-effect-in-get-handler -- Buyers open this from a signed link, and a repeat visit reuses the stored charge.
export const GET: RouteHandler<{ invoiceId: string }> = async (request, context) => {
  try {
    const query = z
      .object({ invoiceId: z.string(), token: z.string() })
      .safeParse(readQuery(request, await context.params))
    if (!query.success || !verifyPaylinkToken(query.data.invoiceId, query.data.token)) {
      return Response.json({ error: 'Invalid or expired token' }, { status: 401 })
    }

    // Fetch and validate Stripe invoice
    const { invoiceId } = query.data
    const invoice = await stripe.invoices.retrieve(invoiceId)
    if (
      invoice === null ||
      !['draft', 'open'].includes(invoice.status ?? '') ||
      (invoice.amount_remaining || 0) <= 0
    ) {
      return Response.json({ error: 'Invoice not payable' }, { status: 400 })
    }

    // Check for existing OpenNode charge
    const existingCharge = await prisma.openNodeCharge.findUnique({
      where: { stripeInvoiceId: invoiceId },
    })

    if (existingCharge) {
      // Redirect to existing charge if still valid
      const checkoutUrl = buildCheckoutUrl(
        existingCharge.openNodeChargeId,
        existingCharge.hostedCheckoutUrl ?? undefined,
      )
      return redirect(checkoutUrl)
    }

    return await createCharge(invoice, invoiceId)
  } catch (error) {
    reportError('OpenNode charge creation failed', error)
    return Response.json({ error: 'Payment processing failed' }, { status: 500 })
  }
}
