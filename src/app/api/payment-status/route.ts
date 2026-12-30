import type { OpenNodeCharge } from '@prisma/client'
import type { NextRequest } from 'next/server'
import type Stripe from 'stripe'

import { getServerSession } from '@/lib/api/get-server-session'
import { readQuery } from '@/lib/api/request'
import prisma from '@/lib/db'
import { sendNowPaymentsStatus } from '@/lib/nowpayments-payment-status'
import { getOpenNodeChargeStatus } from '@/lib/opennode'
import { isOpenNodePaymentConfirmed, processConfirmedOpenNodePayment } from '@/lib/opennode-payment'
import { reportError } from '@/lib/report-error'
import { stripe } from '@/lib/stripe-server'

const getStatusInfo = function getStatusInfo(status: string) {
  switch (status) {
    case 'processing': {
      return {
        canRetry: false,
        description:
          'Your Bitcoin payment has been received and is being confirmed on the blockchain. This usually takes 10-30 minutes.',
        message: 'Payment is processing on the blockchain',
        type: 'processing',
      }
    }
    case 'paid':
    case 'confirmed': {
      return {
        canRetry: false,
        description: 'Your Bitcoin payment has been confirmed and your subscription is now active.',
        message: 'Payment completed successfully',
        type: 'success',
      }
    }
    case 'expired': {
      return {
        canRetry: true,
        description: 'The payment window has expired. You can request a new payment link.',
        message: 'Payment link has expired',
        type: 'expired',
      }
    }
    case 'cancelled': {
      return {
        canRetry: true,
        description: 'The payment was cancelled before completion.',
        message: 'Payment was cancelled',
        type: 'cancelled',
      }
    }
    case 'underpaid': {
      return {
        canRetry: false,
        description: 'The payment amount was less than required. Please contact support.',
        message: 'Payment amount insufficient',
        type: 'error',
      }
    }
    case 'overpaid': {
      return {
        canRetry: false,
        description:
          'You paid more than required. Your subscription is active and we will process the refund.',
        message: 'Payment amount exceeded',
        type: 'warning',
      }
    }
    default: {
      return {
        canRetry: false,
        description: 'Unable to determine payment status. Please contact support if this persists.',
        message: 'Payment status unknown',
        type: 'unknown',
      }
    }
  }
}

const getPaymentStatus = function getPaymentStatus(
  invoice: Stripe.Invoice,
  invoiceId: string,
  openNodeCharge: OpenNodeCharge,
  currentStatus: string,
) {
  const invoiceAmount = (invoice.total || invoice.amount_due || 0) / 100

  // Return user-friendly status information
  return {
    amount: invoiceAmount || openNodeCharge.amount,
    chargeId: openNodeCharge.openNodeChargeId,
    createdAt: openNodeCharge.createdAt,
    currency: invoice.currency || openNodeCharge.currency,
    invoice: {
      amount: invoice.amount_due ? invoice.amount_due / 100 : 0,
      currency: invoice.currency,
      id: invoice.id,
      number: invoice.number,
      status: invoice.status,
    },
    invoiceId,
    status: currentStatus,
    statusInfo: getStatusInfo(currentStatus),
  }
}

// oxlint-disable-next-line react-doctor/nextjs-no-side-effect-in-get-handler -- The billing page polls this. It only records what OpenNode reports for the signed-in owner.
export const GET = async (request: NextRequest): Promise<Response> => {
  try {
    // Authenticate user
    const session = await getServerSession(request)
    if (!session?.user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { invoiceId } = readQuery(request)

    if (invoiceId === undefined || invoiceId === '' || Array.isArray(invoiceId)) {
      return Response.json({ error: 'Invoice ID is required' }, { status: 400 })
    }

    // Get Stripe invoice to verify user ownership
    let invoice = await stripe.invoices.retrieve(invoiceId)
    if (invoice.metadata?.userId !== session.user.id) {
      return Response.json({ error: 'Access denied' }, { status: 403 })
    }

    // Get OpenNode charge status
    const openNodeCharge = await prisma.openNodeCharge.findUnique({
      where: { stripeInvoiceId: invoiceId },
    })

    if (!openNodeCharge) {
      // Crypto buyers since May pay through NOWPayments, which never creates an OpenNode charge.
      return await sendNowPaymentsStatus(invoiceId, invoice)
    }

    // Get fresh status from OpenNode
    const chargeStatus = await getOpenNodeChargeStatus(openNodeCharge.openNodeChargeId)

    // Update local status if different
    if (chargeStatus && chargeStatus.status !== openNodeCharge.status) {
      await prisma.openNodeCharge.update({
        data: {
          status: chargeStatus.status,
          updatedAt: new Date(),
        },
        where: { id: openNodeCharge.id },
      })
    }

    const currentStatus = chargeStatus?.status ?? openNodeCharge.status

    if (isOpenNodePaymentConfirmed(currentStatus)) {
      try {
        await processConfirmedOpenNodePayment(
          { ...openNodeCharge, status: currentStatus },
          currentStatus,
        )
        invoice = await stripe.invoices.retrieve(invoiceId)
      } catch (error) {
        reportError('Confirmed OpenNode payment activation failed', error)
        return Response.json(
          {
            error: 'Payment confirmed, but subscription activation failed. Please contact support.',
          },
          { status: 500 },
        )
      }
    }

    return Response.json(getPaymentStatus(invoice, invoiceId, openNodeCharge, currentStatus))
  } catch (error) {
    reportError('Payment status check failed', error)
    return Response.json({ error: 'Failed to check payment status' }, { status: 500 })
  }
}
