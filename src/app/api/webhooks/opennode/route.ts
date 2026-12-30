import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { readWebhookBody } from '@/lib/api/webhook-body'
import prisma from '@/lib/db'
import { verifyOpenNodeWebhook } from '@/lib/opennode'
import { isOpenNodePaymentConfirmed, processConfirmedOpenNodePayment } from '@/lib/opennode-payment'
import { getDuplicateOpenNodeWebhookAt, logOpenNodePaymentFailure } from '@/lib/opennode-webhook'
import { reportError } from '@/lib/report-error'
import { billingMetadata } from '@/lib/stripe/utils/billing-facts'

export const runtime = 'nodejs'

const chargeSchema = z.object({
  id: z.string().min(1),
  metadata: z.object({ stripe_invoice_id: z.string().min(1) }),
  status: z.string(),
})

export const POST = async (request: NextRequest): Promise<Response> => {
  try {
    const { body: event, error: bodyError } = await readWebhookBody(request)
    if (bodyError) {
      return bodyError
    }

    if (!(event instanceof Object)) {
      console.error('Invalid webhook body', event)
      return Response.json({ error: 'Invalid webhook body' }, { status: 400 })
    }

    // Verify OpenNode signature
    const isValid = await verifyOpenNodeWebhook(event)
    if (!isValid) {
      console.error('Invalid signature', event)

      // In development, log the signature verification failure but continue processing
      // This allows testing with OpenNode's webhook simulator
      if (process.env.VERCEL_ENV === 'production') {
        return Response.json({ error: 'Invalid signature' }, { status: 400 })
      }
      console.warn('Signature verification failed in development - continuing processing')
    }

    const charge = chargeSchema.safeParse(event)
    if (!charge.success) {
      return Response.json({ message: 'OK' })
    }

    const {
      id: chargeId,
      metadata: { stripe_invoice_id: invoiceId },
      status,
    } = charge.data
    console.log(`Processing OpenNode webhook: charge ${chargeId} status ${status}`)

    // Check if already processed (idempotency)
    const existingCharge = await prisma.openNodeCharge.findUnique({
      where: { openNodeChargeId: chargeId },
    })

    const existingMetadata = billingMetadata(existingCharge?.metadata)
    const alreadyProcessedSuccessfully = existingMetadata.processedSuccessfully === true

    const duplicateWebhookAt = getDuplicateOpenNodeWebhookAt({
      alreadyProcessedSuccessfully,
      existingCharge,
      status,
    })

    if (duplicateWebhookAt) {
      console.log(
        `Charge ${chargeId} already processed at ${duplicateWebhookAt.toISOString()} with status ${status}`,
      )
      return Response.json({ message: 'Already processed' })
    }

    // Handle payment confirmation
    if (isOpenNodePaymentConfirmed(status)) {
      try {
        if (!existingCharge) {
          throw new Error(`OpenNode charge ${chargeId} not found for invoice ${invoiceId}`)
        }

        await processConfirmedOpenNodePayment(existingCharge, status)
        console.log('✅ Successfully processed OpenNode payment')
      } catch (error) {
        const paymentError = error instanceof Error ? error : new Error(String(error))
        logOpenNodePaymentFailure(chargeId, paymentError)
        // Return non-2xx so OpenNode retries the webhook for transient failures
        return Response.json({ error: 'Failed to process OpenNode payment' }, { status: 500 })
      }
    } else {
      // For non-payment statuses, just update lastWebhookAt
      await prisma.openNodeCharge.updateMany({
        data: {
          lastWebhookAt: new Date(),
          status,
        },
        where: { openNodeChargeId: chargeId },
      })
    }

    return Response.json({ message: 'OK' })
  } catch (error) {
    reportError('OpenNode webhook processing failed', error)
    return Response.json({ error: 'Webhook processing failed' }, { status: 500 })
  }
}
