import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'

import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { withMethods } from '@/lib/api-middlewares/with-methods'
import { getServerSession } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/db'
import { reportError } from '@/lib/report-error'
import { getSubscription } from '@/lib/server/get-subscription'
import { canAccessFeature } from '@/utils/subscription'

const approvedModeratorSchema = z.array(z.number())

const approveModerators = async function approveModerators(
  userId: string,
  newModeratorChannelIds: number[],
) {
  try {
    // Fetch the current list of approved moderator channel IDs
    const currentModerators = await prisma.approvedModerator.findMany({
      select: { moderatorChannelId: true },
      where: { userId },
    })
    const currentModeratorChannelIds = currentModerators.map((mod) => mod.moderatorChannelId)

    // Determine which moderators to add and which to remove
    const currentIds = new Set(currentModeratorChannelIds)
    const newIds = new Set(newModeratorChannelIds)
    const moderatorsToAdd = newModeratorChannelIds.filter((id) => !currentIds.has(id))
    const moderatorsToRemove = currentModeratorChannelIds.filter((id) => !newIds.has(id))

    await prisma.$transaction(async (tx) => {
      if (moderatorsToRemove.length > 0) {
        await tx.approvedModerator.deleteMany({
          where: {
            moderatorChannelId: { in: moderatorsToRemove },
            userId,
          },
        })
      }

      if (moderatorsToAdd.length > 0) {
        await tx.approvedModerator.createMany({
          data: moderatorsToAdd.map((moderatorChannelId) => ({
            moderatorChannelId,
            userId,
          })),
        })
      }
    })
  } catch (error: unknown) {
    throw new Error(
      `Failed to approve managers: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    )
  }
}

const handler = async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { method } = req

  const session = await getServerSession(req, res, authOptions)

  if (!session?.user || !session.user.id) {
    res.status(403).json({ message: 'Forbidden' })
    return
  }

  const subscription = await getSubscription(session.user.id)
  const tierAccess = canAccessFeature('managers', subscription)

  if (!tierAccess.hasAccess) {
    res.status(403).json({
      error: true,
      message: 'This feature requires Pro subscription',
    })
    return
  }

  if (session?.user?.isImpersonating) {
    res.status(403).json({ message: 'Unauthorized' })
    return
  }

  if (method === 'POST') {
    const body = z
      .object({ moderatorChannelIds: z.array(z.unknown()).max(1000) })
      .safeParse(req.body)
    if (!body.success) {
      res.status(400).json({ message: 'moderatorChannelIds must be an array' })
      return
    }

    const parsedModeratorChannelIds = body.data.moderatorChannelIds.map((id) =>
      Math.trunc(Number(id)),
    )

    const parseResult = approvedModeratorSchema.safeParse(parsedModeratorChannelIds)
    if (!parseResult.success) {
      res.status(400).json({
        errors: parseResult.error.issues,
        message: 'Invalid moderatorChannelIds',
      })
      return
    }

    try {
      await approveModerators(session?.user?.id, parsedModeratorChannelIds)
      res.status(200).json({ message: 'Managers approved successfully' })
    } catch (error: unknown) {
      reportError('Failed to approve managers', error)
      res.status(500).json({ error, message: 'Error approving managers' })
    }
  } else {
    res.setHeader('Allow', ['POST'])
    res.status(405).end(`Method ${method} Not Allowed`)
  }
}

export default withAuthentication(withMethods(['POST'], handler))
