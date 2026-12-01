import { z } from 'zod'

const LIVE_BASE_URL = 'https://api-m.paypal.com'
const SANDBOX_BASE_URL = 'https://api-m.sandbox.paypal.com'

const getBaseUrl = function getBaseUrl(): string {
  if (process.env.PAYPAL_API_BASE) {
    return process.env.PAYPAL_API_BASE
  }
  return process.env.NODE_ENV === 'production' ? LIVE_BASE_URL : SANDBOX_BASE_URL
}

const getClientId = function getClientId(): string {
  const id = process.env.PAYPAL_CLIENT_ID
  if (!id) {
    throw new Error('PAYPAL_CLIENT_ID is not set')
  }
  return id
}

const getClientSecret = function getClientSecret(): string {
  const secret = process.env.PAYPAL_CLIENT_SECRET
  if (!secret) {
    throw new Error('PAYPAL_CLIENT_SECRET is not set')
  }
  return secret
}

const getWebhookId = function getWebhookId(): string {
  const id = process.env.PAYPAL_WEBHOOK_ID
  if (!id) {
    throw new Error('PAYPAL_WEBHOOK_ID is not set')
  }
  return id
}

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
  const data = (await res.json()) as { access_token?: string; error_description?: string }
  if (!res.ok || !data.access_token) {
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

const authedRequest = async function authedRequest<T>(
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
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
    options.body = JSON.stringify(body)
  }
  const res = await fetch(`${getBaseUrl()}${path}`, options)
  const text = await res.text()
  let parsed: unknown
  try {
    parsed = text ? JSON.parse(text) : {}
  } catch {
    parsed = text
  }
  if (!res.ok) {
    const errorBody = payPalErrorBody.safeParse(parsed)
    throw new PayPalApiError(
      res.status,
      `PayPal ${method} ${path} failed: ${res.status} ${typeof parsed === 'string' ? parsed : JSON.stringify(parsed)}`,
      errorBody.success ? errorCodes(errorBody.data) : [],
    )
  }
  return parsed as T
}

interface PayPalLink {
  href: string
  rel: string
  method?: string
}

interface PayPalOrderResponse {
  id: string
  status: string
  links?: PayPalLink[]
}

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
  if (!approveUrl) {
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
  const order = await authedRequest<PayPalOrderResponse>('POST', '/v2/checkout/orders', {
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
  })
  return { approveUrl: findApproveLink(order.links), orderId: order.id }
}

interface PayPalCaptureApiResponse {
  id: string
  status: string
  payer?: { payer_id?: string }
  purchase_units?: {
    payments?: {
      captures?: { id: string; status: string }[]
    }
  }[]
}

export const captureOrder = async function captureOrder(
  orderId: string,
): Promise<PayPalCaptureResult> {
  const res = await authedRequest<PayPalCaptureApiResponse>(
    'POST',
    `/v2/checkout/orders/${orderId}/capture`,
    {},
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

interface PayPalSubscriptionResponse {
  id: string
  status: string
  plan_id?: string
  subscriber?: { payer_id?: string }
  billing_info?: { next_billing_time?: string }
  links?: PayPalLink[]
}

export const createSubscription = async function createSubscription(params: {
  planId: string
  userId: string
  returnUrl: string
  cancelUrl: string
  email?: string
}): Promise<{ subscriptionId: string; approveUrl: string }> {
  const sub = await authedRequest<PayPalSubscriptionResponse>('POST', '/v1/billing/subscriptions', {
    plan_id: params.planId,
    custom_id: params.userId,
    ...(params.email ? { subscriber: { email_address: params.email } } : {}),
    application_context: {
      cancel_url: params.cancelUrl,
      return_url: params.returnUrl,
      shipping_preference: 'NO_SHIPPING',
      user_action: 'SUBSCRIBE_NOW',
    },
  })
  return { approveUrl: findApproveLink(sub.links), subscriptionId: sub.id }
}

export interface PayPalSubscriptionDetails {
  id: string
  status: string
  planId: string | null
  payerId: string | null
  nextBillingTime: string | null
  customId: string | null
}

export const getSubscription = async function getSubscription(
  subscriptionId: string,
): Promise<PayPalSubscriptionDetails> {
  const sub = await authedRequest<PayPalSubscriptionResponse & { custom_id?: string }>(
    'GET',
    `/v1/billing/subscriptions/${subscriptionId}`,
  )
  return {
    customId: sub.custom_id ?? null,
    id: sub.id,
    nextBillingTime: sub.billing_info?.next_billing_time ?? null,
    payerId: sub.subscriber?.payer_id ?? null,
    planId: sub.plan_id ?? null,
    status: sub.status,
  }
}

interface VerifyWebhookResponse {
  verification_status: 'SUCCESS' | 'FAILURE'
}

export const verifyWebhookSignature = async function verifyWebhookSignature(
  headers: Record<string, string | string[] | undefined>,
  rawBody: string,
): Promise<boolean> {
  const get = (name: string): string => {
    const v = headers[name] ?? headers[name.toLowerCase()]
    return Array.isArray(v) ? (v[0] ?? '') : (v ?? '')
  }

  const body = {
    auth_algo: get('paypal-auth-algo'),
    cert_url: get('paypal-cert-url'),
    transmission_id: get('paypal-transmission-id'),
    transmission_sig: get('paypal-transmission-sig'),
    transmission_time: get('paypal-transmission-time'),
    webhook_event: JSON.parse(rawBody),
    webhook_id: getWebhookId(),
  }

  const res = await authedRequest<VerifyWebhookResponse>(
    'POST',
    '/v1/notifications/verify-webhook-signature',
    body,
  )
  return res.verification_status === 'SUCCESS'
}
