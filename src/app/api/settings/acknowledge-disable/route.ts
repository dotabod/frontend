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
    const body = z.object({ notificationId: z.string().min(1) }).safeParse(payload.body)
    if (!body.success) {
      return Response.json({ message: 'Notification ID is required' }, { status: 400 })
    }

    // Update the notification to mark it as acknowledged
    const result = await prisma.disableNotification.updateMany({
      data: {
        acknowledged: true,
      },
      where: {
        id: body.data.notificationId,
        userId: session.user.id,
      },
    })

    if (result.count === 0) {
      return Response.json({ message: 'Notification not found' }, { status: 404 })
    }

    return Response.json({ message: 'Notification acknowledged successfully' })
  } catch (error) {
    captureException(error)
    return Response.json(
      {
        error: error instanceof Error ? error.message : 'Unknown error',
        message: 'Failed to acknowledge disable reason',
      },
      { status: 500 },
    )
  }
}

export const POST = withAuthentication(handler)
