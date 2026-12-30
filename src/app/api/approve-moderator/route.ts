import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { getServerSession } from '@/lib/api/get-server-session'
import { readBody } from '@/lib/api/request'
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

const handler = async function handler(request: NextRequest): Promise<Response> {
  const session = await getServerSession(request)

  if (!session?.user || !session.user.id) {
    return Response.json({ message: 'Forbidden' }, { status: 403 })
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

  if (session?.user?.isImpersonating) {
    return Response.json({ message: 'Unauthorized' }, { status: 403 })
  }

  const payload = await readBody(request)
  if (payload.error) {
    return payload.error
  }
  const body = z
    .object({ moderatorChannelIds: z.array(z.unknown()).max(1000) })
    .safeParse(payload.body)
  if (!body.success) {
    return Response.json({ message: 'moderatorChannelIds must be an array' }, { status: 400 })
  }

  const parsedModeratorChannelIds = body.data.moderatorChannelIds.map((id) =>
    Math.trunc(Number(id)),
  )

  const parseResult = approvedModeratorSchema.safeParse(parsedModeratorChannelIds)
  if (!parseResult.success) {
    return Response.json(
      {
        errors: parseResult.error.issues,
        message: 'Invalid moderatorChannelIds',
      },
      { status: 400 },
    )
  }

  try {
    await approveModerators(session?.user?.id, parsedModeratorChannelIds)
    return Response.json({ message: 'Managers approved successfully' })
  } catch (error: unknown) {
    reportError('Failed to approve managers', error)
    return Response.json({ error, message: 'Error approving managers' }, { status: 500 })
  }
}

export const POST = withAuthentication(handler)
