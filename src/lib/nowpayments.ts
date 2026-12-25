import crypto from 'node:crypto'

import type { Prisma } from '@prisma/client'
import { z } from 'zod'

import { providerReadSignal } from '@/lib/provider-read-signal'

const NOWPAYMENTS_BASE_URL = 'https://api.nowpayments.io/v1'

const getApiKey = function getApiKey(): string {
  const key = process.env.NOWPAYMENTS_API_KEY
  if (key === undefined || key === '') {
    throw new Error('NOWPAYMENTS_API_KEY is not set')
  }
  return key
}

const getIpnSecret = function getIpnSecret(): string {
  const secret = process.env.NOWPAYMENTS_IPN_SECRET
  if (secret === undefined || secret === '') {
    throw new Error('NOWPAYMENTS_IPN_SECRET is not set')
  }
  return secret
}

export interface CreateInvoiceParams {
  price_amount: number
  price_currency: string
  pay_currency?: string
  ipn_callback_url?: string
  order_id?: string
  order_description?: string
  success_url?: string
  cancel_url?: string
}

const invoiceResponse = z.object({
  id: z.union([z.number(), z.string().min(1)]),
  invoice_url: z.string().min(1),
})

export type NowPaymentsInvoiceResponse = z.infer<typeof invoiceResponse>

const NOWPAYMENTS_STATUS_VALUES = [
  'waiting',
  'confirming',
  'confirmed',
  'sending',
  'partially_paid',
  'finished',
  'failed',
  'refunded',
  'expired',
] as const

type NowPaymentsStatus = (typeof NOWPAYMENTS_STATUS_VALUES)[number]

/**
 * Payment body shared by the status endpoint and webhooks (IPNs). The optional
 * fields are ones NOWPayments sends in webhooks.
 */
export interface NowPaymentsPaymentStatus {
  payment_id: number
  payment_status: NowPaymentsStatus
  pay_address: string
  price_amount: number
  price_currency: string
  pay_amount: number
  actually_paid: number
  pay_currency: string
  order_id: string
  order_description: string
  purchase_id: number
  created_at: string
  updated_at: string
  outcome_amount: number
  outcome_currency: string
  parent_payment_id?: number | null
  invoice_id?: number | null
  payin_extra_id?: string | null
  actually_paid_at_fiat?: number
  payment_extra_ids?: Prisma.JsonValue
  fee?: Prisma.JsonObject
}

const request = async function request(
  method: 'GET' | 'POST',
  path: string,
  body?: CreateInvoiceParams,
): Promise<Response> {
  const options: RequestInit = {
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': getApiKey(),
    },
    method,
  }
  if (method === 'GET') {
    options.signal = providerReadSignal()
  }
  if (body !== undefined) {
    options.body = JSON.stringify(body)
  }
  const res = await fetch(`${NOWPAYMENTS_BASE_URL}${path}`, options)
  if (!res.ok) {
    throw new Error(`NOWPayments ${method} ${path} failed: ${res.status} ${await res.text()}`)
  }
  return res
}

export const createNowPaymentsInvoice = async function createNowPaymentsInvoice(
  params: CreateInvoiceParams,
): Promise<NowPaymentsInvoiceResponse> {
  const response = await request('POST', '/invoice', params)
  return invoiceResponse.parse(await response.json())
}

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }

const jsonValue: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonValue),
    z.record(z.string(), jsonValue),
  ]),
)

const sortJson = function sortJson(value: JsonValue): JsonValue {
  if (Array.isArray(value)) {
    return value.map(sortJson)
  }
  if (value instanceof Object) {
    return Object.fromEntries(
      Object.keys(value)
        .toSorted()
        .map((key) => [key, sortJson(value[key])]),
    )
  }
  return value
}

// Canonicalize the entire IPN, including fields we do not use to credit payments.
export const sortObject = function sortObject(
  value: Parameters<typeof jsonValue.parse>[0],
): JsonValue {
  return sortJson(jsonValue.parse(value))
}

export const verifyNowPaymentsSignature = function verifyNowPaymentsSignature(
  body: Parameters<typeof sortObject>[0],
  signature: string | string[] | undefined,
): boolean {
  if (signature === undefined || signature === '' || Array.isArray(signature)) {
    return false
  }
  const secret = getIpnSecret()
  const expected = crypto
    .createHmac('sha512', secret)
    .update(JSON.stringify(sortObject(body)))
    .digest('hex')
  const sigBuf = Buffer.from(signature)
  const expBuf = Buffer.from(expected)
  if (sigBuf.length !== expBuf.length) {
    return false
  }
  return crypto.timingSafeEqual(sigBuf, expBuf)
}

// Only 'finished' guarantees the funds are credited to our NOWPayments balance.
// 'confirmed' (on-chain confirmed, not yet exchanged) and 'sending' (payout in
// Flight) are mid-flow and must NOT mark the Stripe invoice paid.
export const isNowPaymentsConfirmed = function isNowPaymentsConfirmed(
  status: string | null | undefined,
): boolean {
  return status === 'finished'
}

// Keep partial status responses valid. Both IPNs and reconciliation identify a payment by
// these three fields, and the API can omit the optional settlement details.
const paymentStatus = z.object({
  order_id: z.string(),
  payment_id: z.number(),
  payment_status: z.enum(NOWPAYMENTS_STATUS_VALUES),
})

export const isNowPaymentsPaymentStatus = function isNowPaymentsPaymentStatus(
  body: unknown,
): body is NowPaymentsPaymentStatus {
  return paymentStatus.safeParse(body).success
}

/**
 * Current state of one payment, read with the API key alone. The reconciliation job uses it to
 * catch up on IPNs that never arrived; the body has the same fields an IPN carries.
 */
export const getNowPaymentsPayment = async function getNowPaymentsPayment(
  paymentId: string,
): Promise<NowPaymentsPaymentStatus> {
  const response = await request('GET', `/payment/${encodeURIComponent(paymentId)}`)
  let payment: unknown
  try {
    payment = await response.json()
  } catch (error) {
    // Only a body that isn't JSON is unexpected. Report a timeout or lost connection as itself.
    if (!(error instanceof SyntaxError)) {
      throw error
    }
  }
  if (!isNowPaymentsPaymentStatus(payment)) {
    throw new Error(`NOWPayments returned an unexpected body for payment ${paymentId}`)
  }
  return payment
}
