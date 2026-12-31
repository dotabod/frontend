import { captureException } from '@sentry/nextjs'

import prisma from '@/lib/db'
import { isDatabaseUnavailable } from '@/lib/dropped-connection-retry'

export const GET = async (): Promise<Response> => {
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
        bannedAt: null,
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

    return Response.json({ topLive }, { headers: { 'Cache-Control': 'public, s-maxage=15' } })
  } catch (error) {
    if (error instanceof Error && isDatabaseUnavailable(error)) {
      const message = 'Featured streamers unavailable because the database connection failed'
      console.warn(message)
      captureException(new Error(message))
      return new Response(null, { status: 503 })
    }
    captureException(error)
    return new Response(null, { status: 500 })
  }
}
