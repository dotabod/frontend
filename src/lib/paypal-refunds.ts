import type { PayPalOrder } from '@prisma/client'
import { z } from 'zod'

import prisma from '@/lib/db'
import { getCapture, getSale, isPayPalResourceNotFound } from '@/lib/paypal'
import type { PayPalMoney, PayPalSale } from '@/lib/paypal'
import { revokeLifetimeOrder, revokeSubscriptionPayment } from '@/lib/paypal-subscriptions'
import { reportError } from '@/lib/report-error'

const money = z.object({ currency_code: z.string(), value: z.string() })

const refundEvent = z.object({
  event_type: z.string(),
  resource: z.object({
    dispute_outcome: z
      .object({ amount_refunded: money.nullish(), outcome_code: z.string().nullish() })
      .nullish(),
    disputed_transactions: z
      .array(z.object({ seller_transaction_id: z.string().nullish() }))
      .nullish(),
    id: z.string().nullish(),
    links: z.array(z.object({ href: z.string() })).nullish(),
    sale_id: z.string().nullish(),
  }),
})

const REFUND_EVENTS = new Set([
  'CUSTOMER.DISPUTE.RESOLVED',
  'PAYMENT.CAPTURE.REFUNDED',
  'PAYMENT.CAPTURE.REVERSED',
  'PAYMENT.SALE.REFUNDED',
  'PAYMENT.SALE.REVERSED',
])

type RefundEvent = z.infer<typeof refundEvent>
type RefundResource = RefundEvent['resource']

const CAPTURE_LINK = /\/v2\/payments\/captures\/(?<id>[^/?]+)$/u

// A partial refund keeps access. PayPal can send the event before the payment shows the refund,
// so an unchanged payment fails the webhook and PayPal sends it again.
const isFullyRefunded = function isFullyRefunded(
  { event_type: type }: RefundEvent,
  id: string,
  state: string,
): boolean {
  if (state === 'refunded') {
    return true
  }
  if (state === 'partially_refunded') {
    return false
  }
  if (type.endsWith('.REFUNDED')) {
    throw new Error(`PayPal payment ${id} does not show its refund yet: ${state}`)
  }
  // A reversal can be temporary while a dispute is open. Losing the dispute ends access.
  reportError('PayPal reversed a payment without refunding it', null, { id, state })
  return false
}

const revokeSale = async function revokeSale({ paidAt, subscriptionId }: PayPalSale) {
  if (subscriptionId !== null) {
    await revokeSubscriptionPayment(subscriptionId, new Date(paidAt))
  }
}

const handleSale = async function handleSale(event: RefundEvent): Promise<void> {
  const saleId = event.resource.sale_id ?? event.resource.id ?? ''
  if (saleId === '') {
    throw new Error('PayPal refund names no payment')
  }
  const sale = await getSale(saleId)
  if (isFullyRefunded(event, saleId, sale.state)) {
    await revokeSale(sale)
  }
}

const captureIdOf = function captureIdOf({ id, links }: RefundResource): string {
  // A refund only links to the payment it belongs to.
  for (const { href } of links ?? []) {
    const captureId = CAPTURE_LINK.exec(href)?.groups?.id
    if (captureId !== undefined) {
      return captureId
    }
  }
  return id ?? ''
}

const handleCapture = async function handleCapture(event: RefundEvent): Promise<void> {
  const captureId = captureIdOf(event.resource)
  if (captureId === '') {
    throw new Error('PayPal refund names no payment')
  }
  const capture = await getCapture(captureId)
  if (!isFullyRefunded(event, captureId, capture.status.toLowerCase())) {
    return
  }
  const order = await prisma.payPalOrder.findFirst({
    where: {
      OR: [
        { captureId },
        ...(capture.orderId === null ? [] : [{ paypalOrderId: capture.orderId }]),
      ],
    },
  })
  if (order) {
    await revokeLifetimeOrder(order)
  }
}

const isPartOf = (refunded: PayPalMoney | null, paid: PayPalMoney): boolean =>
  refunded !== null &&
  refunded.currency.toLowerCase() === paid.currency.toLowerCase() &&
  refunded.value < paid.value

const orderMoney = ({ amount, currency }: PayPalOrder): PayPalMoney => ({
  currency,
  value: amount,
})

const revokeDisputed = async function revokeDisputed(
  transactionId: string,
  refunded: PayPalMoney | null,
): Promise<void> {
  const order = await prisma.payPalOrder.findFirst({ where: { captureId: transactionId } })
  if (order) {
    if (!isPartOf(refunded, orderMoney(order))) {
      await revokeLifetimeOrder(order)
    }
    return
  }
  try {
    const sale = await getSale(transactionId)
    if (!isPartOf(refunded, sale.amount)) {
      await revokeSale(sale)
    }
  } catch (error) {
    if (!isPayPalResourceNotFound(error)) {
      throw error
    }
    // Disputes cover the whole PayPal account, including payments from outside this site.
    reportError('Lost PayPal dispute matches no payment here', error, { transactionId })
  }
}

const handleDispute = async function handleDispute({ resource }: RefundEvent): Promise<void> {
  const outcome = resource.dispute_outcome
  if (outcome?.outcome_code !== 'RESOLVED_BUYER_FAVOUR') {
    return
  }
  const refunded = outcome.amount_refunded
    ? {
        currency: outcome.amount_refunded.currency_code,
        value: Number(outcome.amount_refunded.value),
      }
    : null
  const transactionIds = (resource.disputed_transactions ?? []).flatMap(
    ({ seller_transaction_id: id }) => (id === null || id === undefined ? [] : [id]),
  )
  if (transactionIds.length === 0) {
    reportError('Lost PayPal dispute names no payment', null, {})
  }
  await Promise.all(
    transactionIds.map(async (id) => {
      await revokeDisputed(id, refunded)
    }),
  )
}

/**
 * Ends access after a full refund or a lost dispute. Safe to repeat and in any order.
 * Other events are ignored.
 */
export const handlePaypalRefundEvent = async function handlePaypalRefundEvent(
  eventType: string,
  rawBody: string,
): Promise<void> {
  if (!REFUND_EVENTS.has(eventType)) {
    return
  }
  const event = refundEvent.parse(JSON.parse(rawBody))
  if (event.event_type.startsWith('PAYMENT.SALE.')) {
    await handleSale(event)
  } else if (event.event_type.startsWith('PAYMENT.CAPTURE.')) {
    await handleCapture(event)
  } else {
    await handleDispute(event)
  }
}
