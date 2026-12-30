import { SubscriptionStatus } from '@prisma/client'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import prisma from '@/lib/db'
import { captureOrder, verifyWebhookSignature } from '@/lib/paypal'
import { handlePaypalRefundEvent } from '@/lib/paypal-refunds'
import {
  cancelPaypalRenewal,
  completeLifetimeOrder,
  markPaypalSubscriptionInactive,
  syncPaypalSubscription,
} from '@/lib/paypal-subscriptions'
import { reportError } from '@/lib/report-error'
import { billingMetadata } from '@/lib/stripe/utils/billing-facts'

export const runtime = 'nodejs'

const paypalWebhookEvent = z.object({
  event_type: z.string().default(''),
  resource: z
    .object({
      billing_agreement_id: z.string().nullish(),
      id: z.string().nullish(),
    })
    .nullish(),
})

const captureApprovedOrder = async function captureApprovedOrder(orderId: string) {
  if (!orderId) {
    return
  }
  const order = await prisma.payPalOrder.findUnique({
    where: { paypalOrderId: orderId },
  })
  if (!order || billingMetadata(order.metadata).processedSuccessfully === true) {
    return
  }
  const capture = await captureOrder(order.paypalOrderId)
  if (capture.status === 'COMPLETED') {
    await completeLifetimeOrder(order, capture)
  }
}

export const POST = async (request: NextRequest): Promise<Response> => {
  try {
    const rawBody = await request.text()
    const valid = await verifyWebhookSignature(Object.fromEntries(request.headers), rawBody)
    if (!valid) {
      console.error('PayPal webhook signature verification failed')
      return Response.json({ error: 'Invalid signature' }, { status: 400 })
    }

    const event = paypalWebhookEvent.parse(JSON.parse(rawBody))
    const resourceId = event.resource?.id ?? ''

    switch (event.event_type) {
      // Subscription lifecycle — resource.id is the PayPal subscription id.
      case 'BILLING.SUBSCRIPTION.ACTIVATED':
      case 'BILLING.SUBSCRIPTION.UPDATED':
      case 'PAYMENT.SALE.COMPLETED': {
        // For recurring payments the subscription id is on billing_agreement_id.
        const subscriptionId = event.resource?.billing_agreement_id ?? resourceId
        if (subscriptionId) {
          await syncPaypalSubscription(subscriptionId)
        }
        break
      }
      case 'BILLING.SUBSCRIPTION.CANCELLED': {
        if (resourceId) {
          await cancelPaypalRenewal(resourceId)
        }
        break
      }
      case 'BILLING.SUBSCRIPTION.EXPIRED': {
        if (resourceId) {
          await markPaypalSubscriptionInactive(resourceId, SubscriptionStatus.CANCELED)
        }
        break
      }
      case 'BILLING.SUBSCRIPTION.SUSPENDED':
      case 'BILLING.SUBSCRIPTION.PAYMENT.FAILED': {
        if (resourceId) {
          await markPaypalSubscriptionInactive(resourceId, SubscriptionStatus.PAST_DUE)
        }
        break
      }
      // Lifetime order approved — backup capture in case the buyer closed the
      // Tab before the return route ran. Skipped if already processed there.
      case 'CHECKOUT.ORDER.APPROVED': {
        await captureApprovedOrder(resourceId)
        break
      }
      default: {
        await handlePaypalRefundEvent(event.event_type, rawBody)
        break
      }
    }

    return Response.json({ message: 'OK' })
  } catch (error) {
    reportError('PayPal webhook processing failed', error)
    return Response.json({ error: 'Webhook processing failed' }, { status: 500 })
  }
}
