import { captureException } from '@sentry/nextjs'
import type { NextApiRequest, NextApiResponse } from 'next'

import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { withMethods } from '@/lib/api-middlewares/with-methods'
import { getServerSession } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/db'
import { buildGsiConfig } from '@/lib/gsi-config'
import { getSubscription } from '@/lib/server/get-subscription'
import { canAccessFeature } from '@/utils/subscription'

const handler = async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  const token = decodeURIComponent(String(req.query.token ?? '')).trim()
  const userId = token || session?.user?.id

  if (session?.user?.isImpersonating === true) {
    res.status(403).json({ message: 'Forbidden' })
    return
  }
  if (userId === undefined || userId === '') {
    res.status(403).json({ message: 'Unauthorized' })
    return
  }

  // Check subscription access
  const subscription = await getSubscription(userId)
  const { hasAccess, requiredTier } = canAccessFeature('autoInstaller', subscription)

  if (!hasAccess) {
    res.status(403).json({ error: 'This feature requires a subscription', requiredTier })
    return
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

    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`)
    res.setHeader('Content-Type', 'text/plain')
    res.status(200).send(fileData)
  } catch (error: unknown) {
    captureException(error)
    res.status(500).json({
      error: error instanceof Error ? error.message : String(error),
      message: 'Failed to get info',
    })
  }
}

export default withMethods(['GET', 'HEAD'], withAuthentication(handler))
