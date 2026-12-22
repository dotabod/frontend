import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { z } from 'zod'

import { authOptions } from '@/lib/auth'
import prisma from '@/lib/db'
import { getSubscription } from '@/lib/server/get-subscription'
import { stripe } from '@/lib/stripe-server'

const requestSchema = z.object({
  action: z.enum(['export', 'delete']),
})

type ExportValue =
  | Date
  | bigint
  | string
  | number
  | boolean
  | null
  | undefined
  | ExportValue[]
  | { [key: string]: ExportValue }
type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }

const exportScalar = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.bigint().transform((value) => value.toString()),
])

const serializeData = function serializeData(data: ExportValue): JsonValue {
  if (data === null || data === undefined) {
    return null
  }

  if (data instanceof Date) {
    return data.toISOString()
  }

  if (Array.isArray(data)) {
    return data.map(serializeData)
  }

  if (data instanceof Object) {
    return Object.fromEntries(
      Object.entries(data).map(([key, value]) => [key, serializeData(value)]),
    )
  }

  return exportScalar.parse(data)
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session?.user || !session.user.id) {
    res.status(401).json({ error: 'Unauthorized' })
    return
  }

  if (session.user.isImpersonating) {
    res.status(401).json({ error: 'Unauthorized' })
    return
  }

  try {
    const { action } = requestSchema.parse(req.body)

    if (action === 'export') {
      // Get all user data
      const userData = await prisma.user.findUnique({
        include: {
          SteamAccount: true,
          approvedModerators: true,
          matches: true,
          mods_mods_mod_user_idTousers: true,
          mods_mods_streamer_user_idTousers: true,
          settings: true,
          streams: true,
          subscription: true,
        },
        where: { id: session.user.id },
      })

      // Transform BigInt values before sending response
      const serializedData = serializeData(userData)

      res.status(200).json({
        data: serializedData,
        message: 'Data exported successfully',
      })
      return
    }

    if (action === 'delete') {
      // First get the user's subscription info
      const subscription = await getSubscription(session.user.id)

      // Cancel Stripe subscription if it exists
      const subscriptionId = subscription?.stripeSubscriptionId ?? ''
      if (subscriptionId) {
        try {
          await stripe.subscriptions.cancel(subscriptionId)
        } catch (error) {
          console.error('Error canceling Stripe subscription:', error)
        }
      }

      // Delete Stripe customer if it exists
      const customerId = subscription?.stripeCustomerId ?? ''
      if (customerId) {
        try {
          await stripe.customers.del(customerId)
        } catch (error) {
          console.error('Error deleting Stripe customer:', error)
        }
      }

      // Delete user data - Prisma will handle cascading deletes
      await prisma.user.delete({
        where: { id: session.user.id },
      })

      res.status(200).json({
        message: 'Account deleted successfully',
      })
    }
  } catch (error) {
    console.error('Error managing data:', error)
    res.status(500).json({ error: 'Failed to process request' })
  }
}
