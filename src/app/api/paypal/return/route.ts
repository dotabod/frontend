import type { NextRequest } from 'next/server'

import { readQuery } from '@/lib/api/request'
import prisma from '@/lib/db'
import { captureOrder } from '@/lib/paypal'
import { completeLifetimeOrder, syncPaypalSubscription } from '@/lib/paypal-subscriptions'
import { reportError } from '@/lib/report-error'

export const runtime = 'nodejs'

const redirect = (location: string) =>
  new Response(null, { headers: { Location: location }, status: 302 })

/**
 * PayPal redirects the buyer here after they approve. For subscriptions we sync
 * the current state so the dashboard reflects it immediately (the webhook is the
 * authoritative source). For lifetime orders we capture the payment.
 */
export const GET = async (request: NextRequest): Promise<Response> => {
  const baseUrl = process.env.NEXTAUTH_URL ?? 'https://dotabod.com'
  const billingUrl = `${baseUrl}/dashboard/billing`
  const query = readQuery(request)
  const { type } = query

  try {
    if (type === 'subscription') {
      const subscriptionId = query.subscription_id ?? ''
      if (Array.isArray(subscriptionId) || !subscriptionId) {
        return redirect(`${billingUrl}?paid=false`)
      }
      await syncPaypalSubscription(subscriptionId)
      return redirect(`${baseUrl}/dashboard?paid=true&paypal=true`)
    }

    if (type === 'order') {
      const orderId = query.token ?? ''
      if (Array.isArray(orderId) || !orderId) {
        return redirect(`${billingUrl}?paid=false`)
      }
      const order = await prisma.payPalOrder.findUnique({ where: { paypalOrderId: orderId } })
      if (!order) {
        return redirect(`${billingUrl}?paid=false`)
      }
      const capture = await captureOrder(orderId)
      if (capture.status !== 'COMPLETED') {
        return redirect(`${billingUrl}?paid=false`)
      }
      await completeLifetimeOrder(order, capture)
      return redirect(`${baseUrl}/dashboard?paid=true&paypal=true`)
    }

    return redirect(`${billingUrl}?paid=false`)
  } catch (error) {
    reportError('PayPal return handling failed', error)
    return redirect(`${billingUrl}?paid=false`)
  }
}
