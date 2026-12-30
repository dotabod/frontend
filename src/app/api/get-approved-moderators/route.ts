import type { NextRequest } from 'next/server'

import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { getServerSession } from '@/lib/api/get-server-session'
import prisma from '@/lib/db'
import { getSubscription } from '@/lib/server/get-subscription'
import { canAccessFeature } from '@/utils/subscription'

const getApprovedModerators = async function getApprovedModerators(
  request: NextRequest,
): Promise<Response> {
  const session = await getServerSession(request)

  if (!session?.user || !session.user.id) {
    return Response.json({ message: 'Forbidden' }, { status: 403 })
  }

  if (session?.user?.isImpersonating) {
    return Response.json({ message: 'Unauthorized' }, { status: 403 })
  }

  const subscription = await getSubscription(session.user.id)
  const tierAccess = canAccessFeature('managers', subscription)

  if (!tierAccess.hasAccess) {
    return Response.json(
      {
        error: true,
        message: 'This feature requires Pro subscription',
      },
      { status: 403 },
    )
  }

  try {
    const moderators = await prisma.approvedModerator.findMany({
      select: {
        createdAt: true,
        moderatorChannelId: true,
      },
      where: {
        userId: {
          equals: session.user.id,
        },
      },
    })
    return Response.json(moderators)
  } catch (error: unknown) {
    return Response.json(
      {
        error: `Failed to fetch approved moderators: ${error instanceof Error ? error.message : String(error)}`,
      },
      { status: 500 },
    )
  }
}

export const GET = withAuthentication(getApprovedModerators)
