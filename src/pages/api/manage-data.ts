import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { z } from 'zod'

import { authOptions } from '@/lib/auth'
import prisma from '@/lib/db'
import { deleteAccount } from '@/lib/delete-account'
import { reportError } from '@/lib/report-error'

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
          // Leave out the Twitch tokens, which would let anyone holding the file act as this user.
          Account: {
            select: {
              createdAt: true,
              provider: true,
              providerAccountId: true,
              scope: true,
              updatedAt: true,
            },
          },
          NowPaymentsInvoice: true,
          OpenNodeCharge: true,
          PayPalOrder: true,
          PayPalSubscription: true,
          SteamAccount: true,
          approvedModerators: true,
          cosmeticLoadouts: true,
          disableNotifications: true,
          matches: true,
          mods_mods_mod_user_idTousers: true,
          mods_mods_streamer_user_idTousers: true,
          notifications: true,
          settings: true,
          streams: true,
          subscription: { include: { giftDetails: true } },
          winLossAdjustments: true,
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

    const { supportHistoryDeleted } = await deleteAccount(session.user.id)
    res.status(200).json({ message: 'Account deleted successfully', supportHistoryDeleted })
  } catch (error) {
    reportError('Error managing data', error)
    res.status(500).json({ error: 'Failed to process request' })
  }
}
