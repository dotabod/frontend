import { captureException } from '@sentry/nextjs'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { getServerSession } from '@/lib/api/get-server-session'
import { readBody } from '@/lib/api/request'
import prisma from '@/lib/db'

const handler = async function handler(request: NextRequest) {
  const session = await getServerSession(request)

  if (!session?.user || !session.user.id) {
    return Response.json({ message: 'Forbidden' }, { status: 403 })
  }

  try {
    const payload = await readBody(request)
    if (payload.error) {
      return payload.error
    }
    const body = z
      .object({ autoResolved: z.boolean().default(false), settingKey: z.string().min(1) })
      .safeParse(payload.body)
    if (!body.success) {
      return Response.json({ message: 'Setting key is required' }, { status: 400 })
    }

    const { settingKey, autoResolved } = body.data
    const now = new Date()

    await prisma.$transaction(async (tx) => {
      // Clear disable reason from setting
      await tx.setting.updateMany({
        data: {
          autoDisabledAt: null,
          autoDisabledBy: null,
          disableReason: null,
          updatedAt: now,
        },
        where: {
          key: settingKey,
          userId: session.user.id,
        },
      })

      // Mark notifications as resolved
      await tx.disableNotification.updateMany({
        data: {
          autoResolved,
          resolvedAt: now,
        },
        where: {
          resolvedAt: null,
          settingKey,
          userId: session.user.id,
        },
      })
    })

    return Response.json({ message: 'Disable reason resolved successfully' })
  } catch (error) {
    captureException(error)
    return Response.json(
      {
        error: error instanceof Error ? error.message : 'Unknown error',
        message: 'Failed to resolve disable reason',
      },
      { status: 500 },
    )
  }
}

export const POST = withAuthentication(handler)
