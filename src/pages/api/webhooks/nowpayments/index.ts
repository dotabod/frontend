import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'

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

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    res.status(405).json({ error: 'Method not allowed' })
    return
  }
  try {
    const body: unknown = req.body
    if (!(body instanceof Object)) {
      res.status(400).json({ error: 'Invalid webhook body' })
      return
    }

    const signature = req.headers['x-nowpayments-sig']
    const valid = verifyNowPaymentsSignature(body, signature)
    if (!valid) {
      // Only local dev (NODE_ENV=development) may bypass for the simulator —
      // Vercel preview deployments are publicly reachable and must reject.
      if (process.env.NODE_ENV !== 'development') {
        console.error('NOWPayments invalid signature', { signature })
        res.status(400).json({ error: 'Invalid signature' })
        return
      }
      console.warn('NOWPayments signature verification failed in development - continuing')
    }

    if (!isNowPaymentsPaymentStatus(body)) {
      console.warn('NOWPayments webhook missing required fields', {
        hasOrderId: 'order_id' in body && z.string().safeParse(body.order_id).success,
        hasPaymentId: 'payment_id' in body && z.number().safeParse(body.payment_id).success,
        status: 'payment_status' in body ? body.payment_status : undefined,
      })
      res.status(200).json({ message: 'OK' })
      return
    }

    const payment = body
    const stripeInvoiceId = payment.order_id

    const invoice = await prisma.nowPaymentsInvoice.findUnique({
      where: { stripeInvoiceId },
    })
    if (!invoice) {
      reportError('NOWPayments payment has no local invoice', null, { stripeInvoiceId })
      res.status(200).json({ message: 'OK' })
      return
    }

    const confirmed = isNowPaymentsConfirmed(payment.payment_status)

    if (invoice.lastWebhookAt && invoice.status === payment.payment_status && !confirmed) {
      res.status(200).json({ message: 'Already processed' })
      return
    }

    if (confirmed) {
      try {
        await processConfirmedNowPaymentsPayment(invoice, payment)
        console.log('✅ Processed NOWPayments payment', invoice.nowPaymentsId)
      } catch (error) {
        reportError('Failed to process NOWPayments payment', error)
        res.status(500).json({ error: 'Failed to process NOWPayments payment' })
        return
      }
    } else {
      await recordNowPaymentsProgress(invoice, payment)
    }

    res.status(200).json({ message: 'OK' })
  } catch (error) {
    reportError('NOWPayments webhook processing failed', error)
    res.status(500).json({ error: 'Webhook processing failed' })
  }
}
