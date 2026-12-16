import { captureException } from '@sentry/nextjs'
import type { NextApiRequest, NextApiResponse } from 'next'

import { withMethods } from '@/lib/api-middlewares/with-methods'
import prisma from '@/lib/db'
import { isDatabaseUnavailable } from '@/lib/dropped-connection-retry'

const handler = async function handler(_req: NextApiRequest, res: NextApiResponse) {
  try {
    const topLive = await prisma.user.findMany({
      orderBy: {
        followers: 'desc',
      },
      select: {
        image: true,
        name: true,
      },
      take: 10,
      where: {
        followers: {
          gte: 1000,
        },
        matches: {
          some: {
            updated_at: {
              // 1 hour ago
              gte: new Date(Date.now() - 60 * 60 * 1000),
            },
          },
        },
        stream_online: true,
      },
    })

    res.setHeader('Cache-Control', 'public, s-maxage=15')
    res.status(200).json({ topLive })
  } catch (error) {
    if (error instanceof Error && isDatabaseUnavailable(error)) {
      const message = 'Featured streamers unavailable because the database connection failed'
      console.warn(message)
      captureException(new Error(message))
      res.status(503).end()
      return
    }
    captureException(error)
    res.status(500).end()
  }
}

export default withMethods(['GET'], handler)
