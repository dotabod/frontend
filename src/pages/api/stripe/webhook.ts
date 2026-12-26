import type { Prisma } from '@prisma/client'
import { SubscriptionStatus } from '@prisma/client'
import type { NextApiRequest, NextApiResponse } from 'next'
import type Stripe from 'stripe'

import { reportError } from '@/lib/report-error'
import { stripe } from '@/lib/stripe-server'
import { handleChargeRefunded, handleChargeSucceeded } from '@/lib/stripe/handlers/charge-events'
import { handleCheckoutCompleted } from '@/lib/stripe/handlers/checkout-events'
import { handleCustomerDeleted } from '@/lib/stripe/handlers/customer-events'
import { handleInvoiceEvent } from '@/lib/stripe/handlers/invoice-events'
import {
  handleSubscriptionDeleted,
  handleSubscriptionEvent,
} from '@/lib/stripe/handlers/subscription-events'
import {
  billingMetadata,
  extractBillingFacts,
  normalizeStripeId,
} from '@/lib/stripe/utils/billing-facts'
import { debugLog } from '@/lib/stripe/utils/debug-log'
import { processEventIdempotently } from '@/lib/stripe/utils/idempotency'
import {
  cancelSubscriptionsInOrder,
  getRenewalInvoiceId,
} from '@/lib/stripe/utils/subscription-utils'
import { withTransaction } from '@/lib/stripe/utils/transaction'

export const config = {
  api: {
    bodyParser: false,
  },
}

const INVOICE_VOIDED = 'invoice.voided'
const SUBSCRIPTION_CREATED = 'customer.subscription.created'

const relevantEventTypes = [
  SUBSCRIPTION_CREATED,
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'customer.deleted',
  'invoice.payment_succeeded',
  'invoice.payment_failed',
  'invoice.marked_uncollectible',
  'invoice.overdue',
  INVOICE_VOIDED,
  // Fallback for invoices marked paid_out_of_band via crypto settlement
  'invoice.paid',
  'checkout.session.completed',
  'charge.succeeded',
  'charge.refunded',
] as const satisfies readonly Stripe.Event.Type[]

type RelevantEvent = Extract<Stripe.Event, { type: (typeof relevantEventTypes)[number] }>
const relevantEvents = new Set<Stripe.Event.Type>(relevantEventTypes)
const isRelevantEvent = (event: Stripe.Event): event is RelevantEvent =>
  relevantEvents.has(event.type)

const findUserByCustomerId = async function findUserByCustomerId(
  customerId: string,
  tx: Prisma.TransactionClient,
): Promise<{ id: string } | null> {
  // Find a subscription with this customer ID
  const subscription = await tx.subscription.findFirst({
    select: { userId: true },
    where: { stripeCustomerId: customerId },
  })

  if (subscription) {
    return { id: subscription.userId }
  }

  return null
}

const getRawBody = async function getRawBody(req: NextApiRequest): Promise<string> {
  const chunks: Uint8Array[] = []
  const body: AsyncIterable<Uint8Array | string> = req
  for await (const chunk of body) {
    chunks.push(chunk instanceof Uint8Array ? chunk : Buffer.from(chunk))
  }
  return Buffer.concat(chunks).toString()
}

const verifyWebhook = async function verifyWebhook(
  req: NextApiRequest,
): Promise<{ event?: Stripe.Event; error?: string }> {
  debugLog('Entering verifyWebhook')
  const signature = req.headers['stripe-signature'] ?? ''
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET ?? ''

  if (signature === '' || !webhookSecret) {
    debugLog('Missing signature or webhook secret')
    return { error: 'Webhook configuration error' }
  }

  try {
    debugLog('Getting raw body')
    const rawBody = await getRawBody(req)
    debugLog('Constructing webhook event')
    // Workers load Stripe's SubtleCrypto build, which only verifies signatures asynchronously.
    const event = await stripe.webhooks.constructEventAsync(rawBody, signature, webhookSecret)
    debugLog('Webhook event constructed successfully', { eventId: event.id })
    debugLog('Exiting verifyWebhook successfully')
    return { event }
  } catch (error: unknown) {
    // Anyone can post here, so a bad signature is logged without alerting.
    console.error('Webhook verification failed:', error)
    debugLog('Webhook verification failed', { error })
    debugLog('Exiting verifyWebhook with error')
    return { error: 'Webhook verification failed' }
  }
}

const cancelCryptoSubscriptions = async function cancelCryptoSubscriptions(
  subscription: Stripe.Subscription,
  tx: Prisma.TransactionClient,
) {
  debugLog('Subscription created event, checking for active crypto subscriptions')
  const customerId = normalizeStripeId(subscription.customer)
  if (customerId === null) {
    throw new Error('Missing subscription customer ID')
  }
  const user = await findUserByCustomerId(customerId, tx)
  debugLog('Found user by customer ID', { userId: user?.id })
  if (!user) {
    debugLog('No user found for customer ID, skipping crypto check')
    return
  }

  debugLog(`Checking active crypto subscriptions for user ${user.id}`)
  const activeCryptoSubscriptions = await tx.subscription.findMany({
    where: {
      NOT: {
        status: SubscriptionStatus.CANCELED,
      },
      metadata: {
        equals: 'true',
        path: ['isCryptoPayment'],
      },
      userId: user.id,
    },
  })
  debugLog(`Found ${activeCryptoSubscriptions.length} active crypto subscriptions`)

  // Cancel any crypto subscriptions and their associated invoices
  await cancelSubscriptionsInOrder(activeCryptoSubscriptions, async (cryptoSub) => {
    debugLog(`Canceling crypto subscription ${cryptoSub.id} due to new regular subscription`)
    const metadata = billingMetadata(cryptoSub.metadata)
    const renewalInvoiceId = getRenewalInvoiceId(metadata)
    if (renewalInvoiceId !== undefined) {
      try {
        debugLog(`Voiding crypto invoice ${renewalInvoiceId} due to switch to regular payments`)
        await stripe.invoices.voidInvoice(renewalInvoiceId)
        debugLog(`Successfully voided invoice ${renewalInvoiceId}`)
      } catch (invoiceError: unknown) {
        reportError('Failed to void invoice', invoiceError, { renewalInvoiceId })
        debugLog(`Failed to void invoice ${renewalInvoiceId}`, { error: invoiceError })
      }
    }
    // Mark the subscription as canceled
    debugLog(`Updating subscription ${cryptoSub.id} status to CANCELED`)
    await tx.subscription.update({
      data: {
        cancelAtPeriodEnd: true,
        metadata: {
          ...metadata,
          switchedAt: new Date().toISOString(),
          switchedToRegular: 'true',
        },
        status: SubscriptionStatus.CANCELED,
        updatedAt: new Date(),
      },
      where: { id: cryptoSub.id },
    })
    debugLog(`Successfully marked crypto subscription ${cryptoSub.id} as canceled`)
  })
}

const processWebhookEvent = async function processWebhookEvent(
  event: Stripe.Event,
  tx: Prisma.TransactionClient,
): Promise<void> {
  debugLog(`Entering processWebhookEvent for event ${event.id} (${event.type})`)
  if (!isRelevantEvent(event)) {
    debugLog(`Event ${event.id} (${event.type}) is not relevant, skipping.`)
    return
  }

  debugLog(`Processing relevant event ${event.id} (${event.type})`)

  const assertHandled = (handled: boolean, context: string) => {
    if (!handled) {
      throw new Error(`Webhook handler reported failure for ${context} on event ${event.id}`)
    }
  }

  switch (event.type) {
    case 'customer.deleted': {
      debugLog(`Calling handleCustomerDeleted for event ${event.id}`)
      const handled = await handleCustomerDeleted(event.data.object, tx)
      assertHandled(handled, event.type)
      debugLog(`Finished handleCustomerDeleted for event ${event.id}`)
      break
    }
    case SUBSCRIPTION_CREATED:
    case 'customer.subscription.updated': {
      const subscription = event.data.object
      debugLog(`Processing ${event.type} for subscription ${subscription.id}`)
      // Handle switching from crypto to regular payments
      if (event.type === SUBSCRIPTION_CREATED) {
        await cancelCryptoSubscriptions(subscription, tx)
      }

      debugLog(`Calling handleSubscriptionEvent for subscription ${subscription.id}`)
      const handled = await handleSubscriptionEvent(subscription, tx, {
        isCreation: event.type === SUBSCRIPTION_CREATED,
      })
      assertHandled(handled, event.type)
      debugLog(`Finished handleSubscriptionEvent for subscription ${subscription.id}`)
      break
    }
    case 'customer.subscription.deleted': {
      const subscription = event.data.object
      debugLog(`Calling handleSubscriptionDeleted for subscription ${subscription.id}`)
      const handled = await handleSubscriptionDeleted(subscription, tx)
      assertHandled(handled, event.type)
      debugLog(`Finished handleSubscriptionDeleted for subscription ${subscription.id}`)
      break
    }
    case 'invoice.payment_succeeded':
    case 'invoice.payment_failed':
    case 'invoice.marked_uncollectible':
    case 'invoice.overdue':
    case 'invoice.paid': {
      const invoice = event.data.object
      debugLog(`Calling handleInvoiceEvent for invoice ${invoice.id} (event: ${event.type})`)
      const handled = await handleInvoiceEvent(invoice, tx)
      assertHandled(handled, event.type)
      debugLog(`Finished handleInvoiceEvent for invoice ${invoice.id} (event: ${event.type})`)
      break
    }
    case 'checkout.session.completed': {
      const session = event.data.object
      debugLog(`Calling handleCheckoutCompleted for session ${session.id}`)
      const handled = await handleCheckoutCompleted(session, tx)
      assertHandled(handled, event.type)
      debugLog(`Finished handleCheckoutCompleted for session ${session.id}`)
      break
    }
    case 'charge.succeeded': {
      const chargeSucceeded = event.data.object
      debugLog(`Calling handleChargeSucceeded for charge ${chargeSucceeded.id}`)
      const handled = await handleChargeSucceeded(chargeSucceeded, tx)
      assertHandled(handled, event.type)
      debugLog(`Finished handleChargeSucceeded for charge ${chargeSucceeded.id}`)
      break
    }
    case 'charge.refunded': {
      const chargeRefunded = event.data.object
      debugLog(`Calling handleChargeRefunded for charge ${chargeRefunded.id}`)
      const handled = await handleChargeRefunded(chargeRefunded, tx)
      assertHandled(handled, event.type)
      debugLog(`Finished handleChargeRefunded for charge ${chargeRefunded.id}`)
      break
    }
    case INVOICE_VOIDED: {
      // Voided invoices are recorded for idempotency without applying subscription changes.
      return
    }
    default: {
      break
    }
  }
  debugLog(`Exiting processWebhookEvent for event ${event.id} (${event.type})`)
}

type RunWebhookTransaction = (
  operation: (tx: Prisma.TransactionClient) => ReturnType<typeof processEventIdempotently>,
) => ReturnType<typeof processEventIdempotently>

export interface WebhookHandlerDependencies {
  processWebhookEvent: typeof processWebhookEvent
  verifyWebhook: typeof verifyWebhook
  withTransaction: RunWebhookTransaction
}

const defaultWebhookHandlerDependencies: WebhookHandlerDependencies = {
  processWebhookEvent,
  verifyWebhook,
  withTransaction,
}

export const createWebhookHandler = function createWebhookHandler(
  dependencies: WebhookHandlerDependencies = defaultWebhookHandlerDependencies,
) {
  return async function handler(req: NextApiRequest, res: NextApiResponse) {
    if (req.method !== 'POST') {
      debugLog('Webhook handler received non-POST request')
      res.status(405).json({ error: 'Method not allowed' })
      return
    }
    debugLog('Webhook handler received POST request')

    debugLog('Verifying webhook signature...')
    const { event, error: verificationError } = await dependencies.verifyWebhook(req)
    debugLog('Webhook verification completed.', { error: verificationError, eventId: event?.id })

    if (verificationError !== undefined) {
      debugLog('Webhook verification failed:', verificationError)
      res.status(400).json({ error: verificationError })
      return
    }

    debugLog('Checking if event is relevant...', { eventId: event?.id, eventType: event?.type })
    if (!event || !isRelevantEvent(event)) {
      debugLog('Event is not relevant or event is null. Responding 200 OK.', {
        eventId: event?.id,
        eventType: event?.type,
      })
      res.status(200).json({ received: true })
      return
    }
    debugLog('Event is relevant.', { eventId: event.id, eventType: event.type })

    try {
      const billingFacts = extractBillingFacts(event)
      debugLog(`Starting processing for event ${event.id} (${event.type})`)
      const result = await dependencies.withTransaction(async (transactionClient) => {
        debugLog(`Inside transaction for event ${event.id} (${event.type})`)
        return await processEventIdempotently(
          event.id,
          event.type,
          billingFacts,
          async (processorTransactionClient) => {
            if (event.type !== INVOICE_VOIDED) {
              debugLog(`Executing processWebhookEvent for event ${event.id} (${event.type})`)
              await dependencies.processWebhookEvent(event, processorTransactionClient)
              debugLog(`Finished processWebhookEvent for event ${event.id} (${event.type})`)
            }
          },
          transactionClient,
        )
      })

      debugLog(`Idempotent processing result for event ${event.id} (${event.type}):`, result)

      if (result.kind === 'duplicate') {
        debugLog(
          `Event ${event.id} (${event.type}) was already processed at ${result.processedAt.toISOString()}. Responding 200 OK.`,
        )
        res.status(200).json({
          processed: true,
          processedAt: result.processedAt,
          received: true,
          skipped: true,
        })
        return
      }

      debugLog(`Successfully processed event ${event.id} (${event.type}). Responding 200 OK.`)
      res.status(200).json({ processed: true, received: true })
    } catch (processingError) {
      reportError('Stripe webhook processing failed', processingError, {
        eventId: event.id,
        eventType: event.type,
      })
      debugLog(`Responding 500 after processing failed for event ${event.id} (${event.type})`)
      res.status(500).json({ error: 'Webhook processing failed', received: true })
    }
  }
}

export default createWebhookHandler()
