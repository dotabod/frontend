import { chargeInfo, createCharge, setCredentials } from 'opennode'
import type { v1 } from 'opennode'
import type Stripe from 'stripe'
import { z } from 'zod'

import { reportError } from '@/lib/report-error'

const apiKey = process.env.OPENNODE_API_KEY
if (apiKey === undefined || apiKey === '') {
  throw new Error('OPENNODE_API_KEY is not set')
}

// Initialize OpenNode client
setCredentials(apiKey, process.env.VERCEL_ENV === 'production' ? 'live' : 'dev')

export interface OpenNodeChargeParams {
  amount: number
  currency: string
  description: string
  customer_email?: string
  notif_email?: string
  customer_name?: string
  order_id?: string
  callback_url: string
  success_url: string
  auto_settle?: boolean
  ttl?: number
  metadata?: {
    customer_id?: Stripe.Invoice['customer']
    stripe_invoice_id?: string
    user_id?: string
  }
}

export interface OpenNodeCharge {
  id: string
  status: string
  amount: number
  currency: string
  metadata?: v1.OpenNodeCharge['metadata']
  hosted_checkout_url: string
}

export const buildCheckoutUrl = function buildCheckoutUrl(
  chargeId: string,
  hostedUrl?: string,
): string {
  const baseUrl =
    hostedUrl ??
    (process.env.VERCEL_ENV === 'production'
      ? `https://checkout.opennode.com/${chargeId}`
      : `https://checkout.dev.opennode.com/${chargeId}`)

  const params: string[] = []
  if (process.env.OPENNODE_CHECKOUT_DEFAULT_LN === 'true') {
    params.push('ln=1')
  }
  if (process.env.OPENNODE_CHECKOUT_HIDE_FIAT === 'true') {
    params.push('hf=1')
  }

  return params.length > 0 ? `${baseUrl}?${params.join('&')}` : baseUrl
}

export const createOpenNodeCharge = async function createOpenNodeCharge(
  params: OpenNodeChargeParams,
): Promise<OpenNodeCharge> {
  try {
    const response = await createCharge(params)
    return {
      ...response,
      amount: response.price,
      hosted_checkout_url: buildCheckoutUrl(response.id),
    }
  } catch (error) {
    reportError('Failed to create OpenNode charge', error)
    throw error
  }
}

const signatureFields = z.object({
  hashed_order: z.string().min(1),
  id: z.string().min(1),
})

export const verifyOpenNodeWebhook = async function verifyOpenNodeWebhook(
  eventData: Parameters<typeof signatureFields.safeParse>[0],
): Promise<boolean> {
  try {
    const parsed = signatureFields.safeParse(eventData)
    if (!parsed.success) {
      return false
    }

    // OpenNode signs only the charge ID. The SDK's verifier requires a full charge,
    // but a valid notification may omit unrelated fields such as the billing address.
    const { createHmac, timingSafeEqual } = await import('node:crypto')
    const expected = createHmac('sha256', apiKey).update(parsed.data.id).digest('hex')
    const received = Buffer.from(parsed.data.hashed_order)
    const signature = Buffer.from(expected)
    return received.length === signature.length && timingSafeEqual(received, signature)
  } catch (error) {
    reportError('OpenNode signature verification failed', error)
    return false
  }
}

export const getOpenNodeChargeStatus = async function getOpenNodeChargeStatus(
  chargeId: string,
): Promise<OpenNodeCharge | null> {
  try {
    const response = await chargeInfo(chargeId)

    return {
      ...response,
      amount: response.price,
      hosted_checkout_url: buildCheckoutUrl(response.id),
    }
  } catch (error) {
    reportError('Failed to get OpenNode charge status', error)
    return null
  }
}
