import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { readWebhookBody } from '@/lib/api/webhook-body'
import prisma from '@/lib/db'
import {
  isNowPaymentsConfirmed,
  isNowPaymentsPaymentStatus,
  verifyNowPaymentsSignature,
} from '@/lib/nowpayments'
import { processConfirmedNowPaymentsPayment } from '@/lib/nowpayments-payment'
import { recordNowPaymentsProgress } from '@/lib/nowpayments-progress'
import { reportError } from '@/lib/report-error'

export const runtime = 'nodejs'

export const POST = async (request: NextRequest): Promise<Response> => {
  try {
    const { body, error: bodyError } = await readWebhookBody(request)
    if (bodyError) {
      return bodyError
    }
    if (!(body instanceof Object)) {
      return Response.json({ error: 'Invalid webhook body' }, { status: 400 })
    }

    const signature = request.headers.get('x-nowpayments-sig') ?? undefined
    const valid = verifyNowPaymentsSignature(body, signature)
    if (!valid) {
      // Only local dev (NODE_ENV=development) may bypass for the simulator —
      // Vercel preview deployments are publicly reachable and must reject.
      if (process.env.NODE_ENV !== 'development') {
        console.error('NOWPayments invalid signature', { signature })
        return Response.json({ error: 'Invalid signature' }, { status: 400 })
      }
      console.warn('NOWPayments signature verification failed in development - continuing')
    }

    if (!isNowPaymentsPaymentStatus(body)) {
      console.warn('NOWPayments webhook missing required fields', {
        hasOrderId: 'order_id' in body && z.string().safeParse(body.order_id).success,
        hasPaymentId: 'payment_id' in body && z.number().safeParse(body.payment_id).success,
        status: 'payment_status' in body ? body.payment_status : undefined,
      })
      return Response.json({ message: 'OK' })
    }

    const payment = body
    const stripeInvoiceId = payment.order_id

    const invoice = await prisma.nowPaymentsInvoice.findUnique({
      where: { stripeInvoiceId },
    })
    if (!invoice) {
      reportError('NOWPayments payment has no local invoice', null, { stripeInvoiceId })
      return Response.json({ message: 'OK' })
    }

    const confirmed = isNowPaymentsConfirmed(payment.payment_status)

    if (invoice.lastWebhookAt && invoice.status === payment.payment_status && !confirmed) {
      return Response.json({ message: 'Already processed' })
    }

    if (confirmed) {
      try {
        await processConfirmedNowPaymentsPayment(invoice, payment)
        console.log('✅ Processed NOWPayments payment', invoice.nowPaymentsId)
      } catch (error) {
        reportError('Failed to process NOWPayments payment', error)
        return Response.json({ error: 'Failed to process NOWPayments payment' }, { status: 500 })
      }
    } else {
      await recordNowPaymentsProgress(invoice, payment)
    }

    return Response.json({ message: 'OK' })
  } catch (error) {
    reportError('NOWPayments webhook processing failed', error)
    return Response.json({ error: 'Webhook processing failed' }, { status: 500 })
  }
}
