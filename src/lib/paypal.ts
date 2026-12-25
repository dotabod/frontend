import { z } from 'zod'

const LIVE_BASE_URL = 'https://api-m.paypal.com'
const SANDBOX_BASE_URL = 'https://api-m.sandbox.paypal.com'

const getBaseUrl = function getBaseUrl(): string {
  const base = process.env.PAYPAL_API_BASE
  if (base !== undefined && base !== '') {
    return base
  }
  return process.env.NODE_ENV === 'production' ? LIVE_BASE_URL : SANDBOX_BASE_URL
}

const getClientId = function getClientId(): string {
  const id = process.env.PAYPAL_CLIENT_ID
  if (id === undefined || id === '') {
    throw new Error('PAYPAL_CLIENT_ID is not set')
  }
  return id
}

const getClientSecret = function getClientSecret(): string {
  const secret = process.env.PAYPAL_CLIENT_SECRET
  if (secret === undefined || secret === '') {
    throw new Error('PAYPAL_CLIENT_SECRET is not set')
  }
  return secret
}

const getWebhookId = function getWebhookId(): string {
  const id = process.env.PAYPAL_WEBHOOK_ID
  if (id === undefined || id === '') {
    throw new Error('PAYPAL_WEBHOOK_ID is not set')
  }
  return id
}

const tokenResponse = z.object({
  access_token: z.string().optional(),
  error_description: z.string().optional(),
})

// PayPal explains a rejected token request in the same JSON shape.
const readToken = async (res: Response) => tokenResponse.parse(await res.json())

const getAccessToken = async function getAccessToken(): Promise<string> {
  const auth = Buffer.from(`${getClientId()}:${getClientSecret()}`).toString('base64')
  const res = await fetch(`${getBaseUrl()}/v1/oauth2/token`, {
    body: 'grant_type=client_credentials',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    method: 'POST',
  })
  const data = await readToken(res)
  if (!res.ok || data.access_token === undefined || data.access_token === '') {
    throw new Error(`PayPal token request failed: ${res.status} ${data.error_description ?? ''}`)
  }
  return data.access_token
}

export class PayPalApiError extends Error {
  readonly status: number
  // PayPal's error name and detail issues, e.g. RESOURCE_NOT_FOUND and INVALID_RESOURCE_ID.
  readonly codes: readonly string[]

  constructor(status: number, message: string, codes: readonly string[] = []) {
    super(message)
    this.name = 'PayPalApiError'
    this.status = status
    this.codes = codes
  }
}

// PayPal's error body names the failure and lists its detail issues.
const payPalErrorBody = z.object({
  details: z.array(z.object({ issue: z.string() })).optional(),
  name: z.string().optional(),
})

type PayPalErrorBody = z.infer<typeof payPalErrorBody>

const errorCodes = function errorCodes({ details = [], name }: PayPalErrorBody): string[] {
  return [...(name === undefined ? [] : [name]), ...details.map(({ issue }) => issue)]
}

// Only PayPal's own answer that the resource does not exist. A bare 404 can also come from a
// wrong API base URL or a proxy, which says nothing about the subscription.
export const isPayPalResourceNotFound = function isPayPalResourceNotFound(
  error: unknown,
): error is PayPalApiError {
  return (
    error instanceof PayPalApiError &&
    error.status === 404 &&
    (error.codes.includes('RESOURCE_NOT_FOUND') || error.codes.includes('INVALID_RESOURCE_ID'))
  )
}

const readBody = async (res: Response): Promise<{ parsed: unknown; text: string }> => {
  const text = await res.text()
  try {
    return { parsed: text ? JSON.parse(text) : {}, text }
  } catch {
    return { parsed: text, text }
  }
}

const authedRequest = async function authedRequest<T>(
  schema: z.ZodType<T>,
  method: 'GET' | 'POST',
  path: string,
  body?: string,
  extraHeaders?: Record<string, string>,
): Promise<T> {
  const token = await getAccessToken()
  const options: RequestInit = {
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
    method,
  }
  if (body !== undefined) {
    options.body = body
  }
  const res = await fetch(`${getBaseUrl()}${path}`, options)
  const { parsed, text } = await readBody(res)
  if (!res.ok) {
    const errorBody = payPalErrorBody.safeParse(parsed)
    throw new PayPalApiError(
      res.status,
      `PayPal ${method} ${path} failed: ${res.status} ${text}`,
      errorBody.success ? errorCodes(errorBody.data) : [],
    )
  }
  return schema.parse(parsed)
}

const linkSchema = z.object({ href: z.string(), rel: z.string() })
type PayPalLink = z.infer<typeof linkSchema>

const approvalResponse = z.object({
  id: z.string().min(1),
  links: z.array(linkSchema).optional(),
})

export interface PayPalCaptureResult {
  orderId: string
  status: string
  captureId: string | null
  payerId: string | null
}

const formatAmount = function formatAmount(amountCents: number): string {
  return (amountCents / 100).toFixed(2)
}

const findApproveLink = function findApproveLink(links: PayPalLink[] | undefined): string {
  const approveUrl = links?.find((l) => l.rel === 'payer-action' || l.rel === 'approve')?.href
  if (approveUrl === undefined || approveUrl === '') {
    throw new Error('PayPal response returned no approval link')
  }
  return approveUrl
}

export const createOrder = async function createOrder(params: {
  amountCents: number
  currency: string
  userId: string
  returnUrl: string
  cancelUrl: string
  description?: string
}): Promise<{ orderId: string; approveUrl: string }> {
  const order = await authedRequest(
    approvalResponse,
    'POST',
    '/v2/checkout/orders',
    JSON.stringify({
      intent: 'CAPTURE',
      payment_source: {
        paypal: {
          experience_context: {
            cancel_url: params.cancelUrl,
            return_url: params.returnUrl,
            shipping_preference: 'NO_SHIPPING',
            user_action: 'PAY_NOW',
          },
        },
      },
      purchase_units: [
        {
          amount: {
            currency_code: params.currency.toUpperCase(),
            value: formatAmount(params.amountCents),
          },
          custom_id: params.userId,
          description: params.description,
        },
      ],
    }),
  )
  return { approveUrl: findApproveLink(order.links), orderId: order.id }
}

const captureResponse = z.object({
  id: z.string().min(1),
  payer: z.object({ payer_id: z.string().optional() }).optional(),
  purchase_units: z
    .array(
      z.object({
        payments: z
          .object({
            captures: z.array(z.object({ id: z.string() })).optional(),
          })
          .optional(),
      }),
    )
    .optional(),
  status: z.string(),
})

export const captureOrder = async function captureOrder(
  orderId: string,
): Promise<PayPalCaptureResult> {
  const res = await authedRequest(
    captureResponse,
    'POST',
    `/v2/checkout/orders/${orderId}/capture`,
    '{}',
    { 'PayPal-Request-Id': `capture-${orderId}` },
  )
  const capture = res.purchase_units?.[0]?.payments?.captures?.[0]
  return {
    captureId: capture?.id ?? null,
    orderId: res.id,
    payerId: res.payer?.payer_id ?? null,
    status: res.status,
  }
}

const subscriptionResponse = z.object({
  billing_info: z
    .object({
      last_payment: z.object({ time: z.string() }).optional(),
      next_billing_time: z.string().optional(),
    })
    .optional(),
  custom_id: z.string().optional(),
  id: z.string().min(1),
  plan_id: z.string().optional(),
  status: z.string(),
  subscriber: z.object({ payer_id: z.string().optional() }).optional(),
})

export const createSubscription = async function createSubscription(params: {
  planId: string
  userId: string
  returnUrl: string
  cancelUrl: string
  email?: string
}): Promise<{ subscriptionId: string; approveUrl: string }> {
  const subscriber =
    params.email === undefined || params.email === '' ? undefined : { email_address: params.email }
  const sub = await authedRequest(
    approvalResponse,
    'POST',
    '/v1/billing/subscriptions',
    JSON.stringify({
      application_context: {
        cancel_url: params.cancelUrl,
        return_url: params.returnUrl,
        shipping_preference: 'NO_SHIPPING',
        user_action: 'SUBSCRIBE_NOW',
      },
      custom_id: params.userId,
      plan_id: params.planId,
      subscriber,
    }),
  )
  return { approveUrl: findApproveLink(sub.links), subscriptionId: sub.id }
}

export interface PayPalSubscriptionDetails {
  id: string
  status: string
  planId: string | null
  payerId: string | null
  lastPaymentTime: string | null
  nextBillingTime: string | null
  customId: string | null
}

export const getSubscription = async function getSubscription(
  subscriptionId: string,
): Promise<PayPalSubscriptionDetails> {
  const sub = await authedRequest(
    subscriptionResponse,
    'GET',
    `/v1/billing/subscriptions/${subscriptionId}`,
  )
  return {
    customId: sub.custom_id ?? null,
    id: sub.id,
    lastPaymentTime: sub.billing_info?.last_payment?.time ?? null,
    nextBillingTime: sub.billing_info?.next_billing_time ?? null,
    payerId: sub.subscriber?.payer_id ?? null,
    planId: sub.plan_id ?? null,
    status: sub.status,
  }
}

export interface PayPalMoney {
  currency: string
  value: number
}

export interface PayPalSale {
  amount: PayPalMoney
  paidAt: string
  state: string
  subscriptionId: string | null
}

const saleResponse = z.object({
  amount: z.object({ currency: z.string(), total: z.string() }),
  billing_agreement_id: z.string().optional(),
  create_time: z.string(),
  state: z.string(),
})

// Refund and dispute events name the payment, not its subscription. Only this older endpoint
// links the two.
export const getSale = async function getSale(saleId: string): Promise<PayPalSale> {
  const sale = await authedRequest(
    saleResponse,
    'GET',
    `/v1/payments/sale/${encodeURIComponent(saleId)}`,
  )
  return {
    amount: { currency: sale.amount.currency, value: Number(sale.amount.total) },
    paidAt: sale.create_time,
    state: sale.state.toLowerCase(),
    subscriptionId: sale.billing_agreement_id ?? null,
  }
}

export interface PayPalPayment {
  outcome: 'failed' | 'paid' | 'refunded'
  paidAt: Date
}

const transactionsResponse = z.object({
  links: z.array(z.object({ href: z.string(), rel: z.string() })).optional(),
  total_pages: z.number().optional(),
  transactions: z
    .array(
      z.object({
        amount_with_breakdown: z.object({ gross_amount: z.object({ value: z.string() }) }),
        status: z.string(),
        time: z.string(),
      }),
    )
    .optional(),
})

const PAYMENT_OUTCOMES = new Map<string, PayPalPayment['outcome']>([
  ['DECLINED', 'failed'],
  ['FAILED', 'failed'],
  ['REFUNDED', 'refunded'],
])
// PayPal documents no limit on the range, so ask only for the current period and some margin.
const PAYMENT_RANGE_DAYS = { annual: 400, monthly: 62 }
const MAX_PAGES = 10

type TransactionsPage = z.infer<typeof transactionsResponse>

const nextPagePath = function nextPagePath(page: TransactionsPage, pagesRead: number) {
  const next = page.links?.find(({ rel }) => rel === 'next')?.href
  if (next === undefined && pagesRead >= (page.total_pages ?? 1)) {
    return null
  }
  if (next === undefined || pagesRead >= MAX_PAGES) {
    // Deciding from part of the list could end or keep access wrongly.
    throw new Error('PayPal did not return the full payment list')
  }
  const { pathname, search } = new URL(next)
  return `${pathname}${search}`
}

/** Lists a subscription's payments, newest first. */
export const listPayments = async function listPayments(
  subscriptionId: string,
  priceType: string,
): Promise<PayPalPayment[]> {
  const days = PAYMENT_RANGE_DAYS[priceType === 'annual' ? 'annual' : 'monthly']
  const range = new URLSearchParams({
    end_time: new Date().toISOString(),
    start_time: new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString(),
  })
  const transactions: NonNullable<TransactionsPage['transactions']> = []
  let path: string | null =
    `/v1/billing/subscriptions/${encodeURIComponent(subscriptionId)}/transactions?${range.toString()}`
  let pagesRead = 0
  while (path !== null) {
    // oxlint-disable-next-line no-await-in-loop -- Each page names the next one.
    const page: TransactionsPage = await authedRequest(transactionsResponse, 'GET', path)
    transactions.push(...(page.transactions ?? []))
    pagesRead += 1
    path = nextPagePath(page, pagesRead)
  }
  const payments = transactions.flatMap(
    ({ amount_with_breakdown: { gross_amount: gross }, status, time }): PayPalPayment[] =>
      // Money sent back can be listed as its own negative entry.
      Number(gross.value) > 0
        ? [{ outcome: PAYMENT_OUTCOMES.get(status) ?? 'paid', paidAt: new Date(time) }]
        : [],
  )
  return payments.toSorted((a, b) => b.paidAt.getTime() - a.paidAt.getTime())
}

const paymentCaptureResponse = z.object({
  status: z.string(),
  supplementary_data: z
    .object({ related_ids: z.object({ order_id: z.string().optional() }).optional() })
    .optional(),
})

export const getCapture = async function getCapture(
  captureId: string,
): Promise<{ orderId: string | null; status: string }> {
  const capture = await authedRequest(
    paymentCaptureResponse,
    'GET',
    `/v2/payments/captures/${encodeURIComponent(captureId)}`,
  )
  return {
    orderId: capture.supplementary_data?.related_ids?.order_id ?? null,
    status: capture.status,
  }
}

// PayPal answers this when the subscription was never approved or has already ended.
const isAlreadyInactive = (error: unknown): error is PayPalApiError =>
  error instanceof PayPalApiError &&
  error.status === 422 &&
  error.codes.includes('SUBSCRIPTION_STATUS_INVALID')

export const cancelSubscription = async function cancelSubscription(
  subscriptionId: string,
  reason: string,
): Promise<void> {
  try {
    await authedRequest(
      z.unknown(),
      'POST',
      `/v1/billing/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`,
      JSON.stringify({ reason }),
    )
  } catch (error) {
    if (!isPayPalResourceNotFound(error) && !isAlreadyInactive(error)) {
      throw error
    }
  }
}

const verificationResponse = z.object({
  verification_status: z.enum(['SUCCESS', 'FAILURE']),
})

export const verifyWebhookSignature = async function verifyWebhookSignature(
  headers: Record<string, string | string[] | undefined>,
  rawBody: string,
): Promise<boolean> {
  const get = (name: string): string => {
    const v = headers[name] ?? headers[name.toLowerCase()]
    return Array.isArray(v) ? (v[0] ?? '') : (v ?? '')
  }

  const webhookEvent: unknown = JSON.parse(rawBody)
  const body = {
    auth_algo: get('paypal-auth-algo'),
    cert_url: get('paypal-cert-url'),
    transmission_id: get('paypal-transmission-id'),
    transmission_sig: get('paypal-transmission-sig'),
    transmission_time: get('paypal-transmission-time'),
    webhook_event: webhookEvent,
    webhook_id: getWebhookId(),
  }

  const res = await authedRequest(
    verificationResponse,
    'POST',
    '/v1/notifications/verify-webhook-signature',
    JSON.stringify(body),
  )
  return res.verification_status === 'SUCCESS'
}
