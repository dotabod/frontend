import { captureException } from '@sentry/nextjs'

import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { getServerSession } from '@/lib/api/get-server-session'
import prisma from '@/lib/db'
import { buildGsiConfig } from '@/lib/gsi-config'
import { getSubscription } from '@/lib/server/get-subscription'
import { canAccessFeature } from '@/utils/subscription'

export const GET = withAuthentication<{ token: string }>(async (request, context) => {
  const session = await getServerSession(request)
  const params = await context.params
  const token = decodeURIComponent(params.token).trim()
  const userId = token || session?.user?.id

  if (session?.user?.isImpersonating === true) {
    return Response.json({ message: 'Forbidden' }, { status: 403 })
  }
  if (userId === undefined || userId === '') {
    return Response.json({ message: 'Unauthorized' }, { status: 403 })
  }

  // Check subscription access
  const subscription = await getSubscription(userId)
  const { hasAccess, requiredTier } = canAccessFeature('autoInstaller', subscription)

  if (!hasAccess) {
    return Response.json(
      { error: 'This feature requires a subscription', requiredTier },
      { status: 403 },
    )
  }

  try {
    const response = await prisma.user.findFirstOrThrow({
      select: {
        name: true,
      },
      where: {
        id: userId,
      },
    })

    const fileName = `gamestate_integration_dotabod-${response.name}.cfg`
    const fileData = buildGsiConfig(userId)

    return new Response(fileData, {
      headers: {
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'Content-Type': 'text/plain',
      },
    })
  } catch (error: unknown) {
    captureException(error)
    return Response.json(
      {
        error: error instanceof Error ? error.message : String(error),
        message: 'Failed to get info',
      },
      { status: 500 },
    )
  }
})
