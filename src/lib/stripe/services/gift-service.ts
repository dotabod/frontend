import { SubscriptionStatus, TransactionType } from '@prisma/client'
import type { Prisma } from '@prisma/client'
import type Stripe from 'stripe'

import { runBackgroundTask } from '@/lib/background-task'
import { stripe } from '@/lib/stripe-server'
import { getSubscriptionTier } from '@/utils/subscription'

import { isPresentStripeId } from '../utils/billing-facts'
import { withErrorHandling } from '../utils/error-handling'
import { CustomerService } from './customer-service'
import { applyGiftCredit, createGiftCreditDependencies } from './gift-credit-service'
import type { GiftCreditInput, GiftCreditResult } from './gift-credit-service'

const applyWithLiveDependencies = async function applyWithLiveDependencies(
  input: GiftCreditInput,
): Promise<GiftCreditResult> {
  return await applyGiftCredit(input, createGiftCreditDependencies())
}

/**
 * Applies a gift recipient's credit inside this invocation. It used to POST to our own
 * /api/stripe/apply-gift-credit, but a Worker's fetch() to its own hostname never reaches the
 * Worker, so that call failed for every gift. Workers also end the request once the response is
 * sent, so the work is registered as background work or it may never finish.
 */
export const scheduleGiftCreditAutoApply = async function scheduleGiftCreditAutoApply(
  input: GiftCreditInput,
  apply: (input: GiftCreditInput) => Promise<GiftCreditResult> = applyWithLiveDependencies,
): Promise<void> {
  const autoApply = async () => {
    try {
      const result = await apply(input)
      if (result.kind !== 'applied') {
        console.log(`Gift credit not applied for user ${input.userId}: ${result.kind}`)
      }
    } catch (autoApplyError) {
      // Don't fail the overall process if auto-apply fails
      console.error(`Failed to auto-apply gift credits for user ${input.userId}:`, autoApplyError)
    }
  }
  await runBackgroundTask(autoApply())
}

const getGiftQuantity = async function getGiftQuantity(
  session: Stripe.Checkout.Session,
): Promise<number> {
  // Checkout lets the buyer adjust the quantity after the session was created.
  try {
    const { data } = await stripe.checkout.sessions.listLineItems(session.id, { limit: 1 })
    if (data.length > 0) {
      return data[0].quantity ?? 1
    }
  } catch (error) {
    console.error('Error retrieving line items:', error)
  }
  return Math.trunc(Number(session.metadata?.giftQuantity ?? '1'))
}

/**
 * Service for managing gift subscription operations using Stripe customer balance credits
 */
export class GiftService {
  private readonly customerService: CustomerService

  private readonly tx: Prisma.TransactionClient

  constructor(tx: Prisma.TransactionClient) {
    this.tx = tx
    this.customerService = new CustomerService(tx)
  }

  /**
   * Processes a gift checkout session using customer balance credits
   * @param session The Stripe checkout session
   * @returns True if the operation was successful, false otherwise
   */
  async processGiftCheckout(session: Stripe.Checkout.Session): Promise<boolean> {
    const { metadata } = session
    if (!metadata || !isPresentStripeId(metadata.recipientUserId)) {
      return false
    }

    const { recipientUserId } = metadata
    return (
      (await withErrorHandling(
        async () => {
          const giftSenderName = metadata.giftSenderName ?? 'Anonymous'
          const giftMessage = metadata.giftMessage ?? ''
          const giftType = metadata.giftDuration ?? 'monthly'

          const giftQuantity = await getGiftQuantity(session)

          // Get the payment amount from the checkout session
          const paymentAmount = session.amount_total ?? 0

          // Find the recipient user
          const recipientUser = await this.tx.user.findUnique({
            select: {
              email: true,
              id: true,
              image: true,
              locale: true,
              name: true,
            },
            where: { id: recipientUserId },
          })

          if (!recipientUser) {
            console.error(`Recipient user not found: ${recipientUserId}`)
            return false
          }

          // Ensure the recipient has a Stripe customer ID
          const recipientCustomerId = await this.customerService.ensureCustomer(recipientUser)

          // Calculate credit amount based on the gift parameters
          const creditAmount = GiftService.calculateCreditAmount(giftType, giftQuantity)

          // Add the credit to the customer's balance
          await GiftService.addCustomerBalanceCredit(recipientCustomerId, creditAmount, {
            checkoutSessionId: session.id,
            giftMessage,
            giftQuantity: giftQuantity.toString(),
            giftSenderEmail: metadata.giftSenderEmail ?? '',
            giftSenderName,
            giftType,
            gifterId: metadata.gifterId ?? '',
            recipientId: recipientUserId,
          })

          // Create a gift transaction record for auditing purposes
          const giftTransaction = await this.tx.giftTransaction.create({
            data: {
              amount: paymentAmount || 0,
              currency: session.currency ?? 'usd',
              giftQuantity,
              // Create a relation to a placeholder gift subscription
              giftSubscription: {
                create: {
                  giftMessage,
                  giftQuantity,
                  giftType,
                  senderName: giftSenderName,
                  // Create a placeholder subscription for the gift
                  subscription: {
                    create: {
                      isGift: true,
                      metadata: {
                        checkoutSessionId: session.id,
                        creditAmount: creditAmount.toString(),
                        giftQuantity: giftQuantity.toString(),
                        giftType,
                      },
                      status: SubscriptionStatus.ACTIVE,
                      stripeCustomerId: recipientCustomerId,
                      tier: getSubscriptionTier(null, SubscriptionStatus.ACTIVE),
                      transactionType:
                        giftType === 'lifetime'
                          ? TransactionType.LIFETIME
                          : TransactionType.RECURRING,
                      userId: recipientUserId,
                    },
                  },
                },
              },
              giftType,
              gifterId: metadata.gifterId ?? null,
              metadata: {
                checkoutSessionId: session.id,
                creditAmount: creditAmount.toString(),
                giftMessage,
                giftSenderEmail: metadata.giftSenderEmail ?? '',
                giftSenderName,
              },
              recipientId: recipientUserId,
              stripeSessionId: session.id,
            },
          })

          // Create a notification for the recipient
          await this.tx.notification.create({
            data: {
              giftSubscriptionId: giftTransaction.giftSubscriptionId,
              isRead: false,
              type: 'GIFT_SUBSCRIPTION',
              userId: recipientUserId,
            },
          })

          // Check if we should automatically apply the credits
          // We do this by checking if the user has an active subscription
          const existingSubscription = await this.tx.subscription.findFirst({
            where: {
              isGift: false,
              status: { in: ['ACTIVE', 'TRIALING'] },
              userId: recipientUserId,
            },
          })

          // If the user doesn't have an active subscription, attempt to apply the credits automatically.
          // The apply reads nothing this transaction writes (the credit is already in Stripe and the
          // Customer id is passed along), so it does not need to wait for the commit.
          if (!existingSubscription) {
            void scheduleGiftCreditAutoApply({
              stripeCustomerId: recipientCustomerId,
              userId: recipientUserId,
            })
          }

          return true
        },
        `processGiftCheckout(${session.id})`,
        recipientUserId,
      )) !== null
    )
  }

  /**
   * Calculates the amount of credit to give based on gift type and quantity
   * @param giftType The type of gift (monthly, annual, lifetime)
   * @param giftQuantity The quantity of the gift
   * @returns The credit amount in cents (negative value to reduce what customer owes)
   */
  private static calculateCreditAmount(giftType: string, giftQuantity: number): number {
    // Get the monthly price from environment variables or configuration
    const monthlyPrice = 600
    const annualPrice = 5700
    const lifetimePrice = 9900

    let creditAmount = 0

    switch (giftType) {
      case 'monthly': {
        creditAmount = monthlyPrice * giftQuantity
        break
      }
      case 'annual': {
        creditAmount = annualPrice * giftQuantity
        break
      }
      case 'lifetime': {
        creditAmount = lifetimePrice
        break
      }
      default: {
        creditAmount = monthlyPrice * giftQuantity
      }
    }

    // Return negative amount (credit to reduce what customer owes)
    return -creditAmount
  }

  /**
   * Adds credit to a customer's balance
   * @param customerId The Stripe customer ID
   * @param amount The amount to credit (negative value for credit, positive for debit)
   * @param metadata Additional metadata to store with the transaction
   * @returns The created customer balance transaction
   */
  private static async addCustomerBalanceCredit(
    customerId: string,
    amount: number,
    metadata: Record<string, string>,
  ): Promise<Stripe.CustomerBalanceTransaction> {
    try {
      const balanceTransaction = await stripe.customers.createBalanceTransaction(customerId, {
        // Negative amount to credit the customer
        amount,
        currency: 'usd',
        description: `Gift subscription credit: ${metadata.giftType} x ${metadata.giftQuantity}`,
        metadata,
      })

      return balanceTransaction
    } catch (error) {
      console.error(`Failed to add credit to customer ${customerId}:`, error)
      throw error
    }
  }
}
