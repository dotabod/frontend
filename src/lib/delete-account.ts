import { Stripe } from 'stripe'

import prisma from '@/lib/db'
import { deleteHubSpotContact } from '@/lib/hubspot'
import { cancelSubscription } from '@/lib/paypal'
import { stripe } from '@/lib/stripe-server'

const ENDED_PAYPAL_STATUSES = new Set(['CANCELED', 'CANCELLED', 'EXPIRED'])

const ignoreMissing = async (request: Promise<unknown>) => {
  try {
    await request
  } catch (error) {
    // Already gone, for example because an earlier attempt got this far.
    if (!(error instanceof Stripe.errors.StripeError && error.code === 'resource_missing')) {
      throw error
    }
  }
}

const present = (values: (string | null)[]) => [
  ...new Set(values.filter((value): value is string => value !== null && value !== '')),
]

/**
 * Erases an account. Billing is stopped first and any failure there aborts the deletion,
 * because without the account nobody could find the subscription that keeps charging.
 */
export const deleteAccount = async (
  userId: string,
): Promise<{ supportHistoryDeleted: boolean }> => {
  const user = await prisma.user.findUniqueOrThrow({
    select: {
      PayPalSubscription: { select: { paypalSubscriptionId: true, status: true } },
      email: true,
      subscription: { select: { stripeCustomerId: true, stripeSubscriptionId: true } },
    },
    where: { id: userId },
  })

  await Promise.all(
    user.PayPalSubscription.flatMap(({ paypalSubscriptionId, status }) =>
      ENDED_PAYPAL_STATUSES.has(status)
        ? []
        : [cancelSubscription(paypalSubscriptionId, 'Dotabod account deleted')],
    ),
  )

  // PayPal and crypto rows carry their own prefixes. Only Stripe's ids start with sub_.
  const subscriptionIds = present(
    user.subscription.map(({ stripeSubscriptionId }) => stripeSubscriptionId),
  ).filter((id) => id.startsWith('sub_'))
  await Promise.all(
    subscriptionIds.map(async (id) => {
      await ignoreMissing(stripe.subscriptions.cancel(id))
    }),
  )
  await Promise.all(
    present(user.subscription.map(({ stripeCustomerId }) => stripeCustomerId)).map(async (id) => {
      await ignoreMissing(stripe.customers.del(id))
    }),
  )

  await prisma.$transaction([
    // These two tables don't cascade when a user is deleted.
    prisma.mods.deleteMany({
      where: { OR: [{ mod_user_id: userId }, { streamer_user_id: userId }] },
    }),
    prisma.streams.deleteMany({ where: { userId } }),
    prisma.user.delete({ where: { id: userId } }),
  ])

  // After the database, so the hourly contact sync can't add the contact back.
  const token = process.env.HUBSPOT_PRIVATE_APP_TOKEN ?? ''
  const { email } = user
  if (email === null || email === '') {
    return { supportHistoryDeleted: true }
  }
  return { supportHistoryDeleted: token !== '' && (await deleteHubSpotContact(token, email)) }
}
