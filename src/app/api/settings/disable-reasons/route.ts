import { captureException } from '@sentry/nextjs'
import type { NextRequest } from 'next/server'

import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { getServerSession } from '@/lib/api/get-server-session'
import prisma from '@/lib/db'

const handler = async function handler(request: NextRequest) {
  const session = await getServerSession(request)

  if (!session?.user || !session.user.id) {
    return Response.json({ message: 'Forbidden' }, { status: 403 })
  }

  try {
    // Get all unresolved disable reasons for the user
    const disableReasons = await prisma.disableNotification.findMany({
      orderBy: {
        createdAt: 'desc',
      },
      where: {
        resolvedAt: null,
        userId: session.user.id,
      },
    })

    // Also get settings with disable reasons
    const disabledSettings = await prisma.setting.findMany({
      select: {
        autoDisabledAt: true,
        autoDisabledBy: true,
        disableMetadata: true,
        disableReason: true,
        key: true,
      },
      where: {
        disableReason: {
          not: null,
        },
        userId: session.user.id,
      },
    })

    return Response.json({
      disabledSettings,
      notifications: disableReasons,
    })
  } catch (error) {
    captureException(error)
    return Response.json(
      {
        error: error instanceof Error ? error.message : 'Unknown error',
        message: 'Failed to get disable reasons',
      },
      { status: 500 },
    )
  }
}

export const GET = withAuthentication(handler)
