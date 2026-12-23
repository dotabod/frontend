import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'

import prisma from '@/lib/db'
import { verifyOpenNodeWebhook } from '@/lib/opennode'
import { isOpenNodePaymentConfirmed, processConfirmedOpenNodePayment } from '@/lib/opennode-payment'
import { reportError } from '@/lib/report-error'
import { billingMetadata } from '@/lib/stripe/utils/billing-facts'

export const runtime = 'nodejs'

export const logOpenNodePaymentFailure = (chargeId: string, error: Error) => {
  reportError('Failed to process OpenNode payment', error, { chargeId })
}

type ExistingOpenNodeCharge = Pick<
  NonNullable<Awaited<ReturnType<typeof prisma.openNodeCharge.findUnique>>>,
  'lastWebhookAt' | 'status'
>

export const getDuplicateOpenNodeWebhookAt = ({
  alreadyProcessedSuccessfully,
  existingCharge,
  status,
}: {
  alreadyProcessedSuccessfully: boolean
  existingCharge: ExistingOpenNodeCharge | null
  status: string
}) => {
  if (!existingCharge?.lastWebhookAt || existingCharge.status !== status) {
    return null
  }

  if (status !== 'paid' && status !== 'confirmed') {
    return existingCharge.lastWebhookAt
  }

  return alreadyProcessedSuccessfully ? existingCharge.lastWebhookAt : null
}

const chargeSchema = z.object({
  id: z.string().min(1),
  metadata: z.object({ stripe_invoice_id: z.string().min(1) }),
  status: z.string(),
})

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    // In Next.js, req.body is already parsed for application/json content-type
    const event: unknown = req.body

    if (!(event instanceof Object)) {
      console.error('Invalid webhook body', req.body)
      res.status(400).json({ error: 'Invalid webhook body' })
      return
    }

    // Verify OpenNode signature
    const isValid = await verifyOpenNodeWebhook(event)
    if (!isValid) {
      console.error('Invalid signature', event)

      // In development, log the signature verification failure but continue processing
      // This allows testing with OpenNode's webhook simulator
      if (process.env.VERCEL_ENV === 'production') {
        res.status(400).json({ error: 'Invalid signature' })
        return
      }
      console.warn('Signature verification failed in development - continuing processing')
    }

    const charge = chargeSchema.safeParse(event)
    if (!charge.success) {
      res.status(200).json({ message: 'OK' })
      return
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
      res.status(200).json({ message: 'Already processed' })
      return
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
        res.status(500).json({ error: 'Failed to process OpenNode payment' })
        return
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

    res.status(200).json({ message: 'OK' })
  } catch (error) {
    reportError('OpenNode webhook processing failed', error)
    res.status(500).json({ error: 'Webhook processing failed' })
  }
}
