import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { readBody } from '@/lib/api/request'
import prisma from '@/lib/db'
import { deleteAccount } from '@/lib/delete-account'
import { reportError } from '@/lib/report-error'
import { readSession } from '@/lib/server/read-session'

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

export const POST = async (request: NextRequest): Promise<Response> => {
  const session = await readSession(request)
  if (!session?.user || !session.user.id) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (session.user.isImpersonating) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const payload = await readBody(request)
    if (payload.error) {
      return payload.error
    }
    const { action } = requestSchema.parse(payload.body)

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

      return Response.json({
        data: serializedData,
        message: 'Data exported successfully',
      })
    }

    const { supportHistoryDeleted } = await deleteAccount(session.user.id)
    return Response.json({ message: 'Account deleted successfully', supportHistoryDeleted })
  } catch (error) {
    reportError('Error managing data', error)
    return Response.json({ error: 'Failed to process request' }, { status: 500 })
  }
}
