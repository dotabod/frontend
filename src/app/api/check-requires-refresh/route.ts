import { captureException } from '@sentry/nextjs'
import type { NextRequest } from 'next/server'

import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { getServerSession } from '@/lib/api/get-server-session'
import prisma from '@/lib/db'

const handler = async function handler(request: NextRequest): Promise<Response> {
  const session = await getServerSession(request)
  if (session?.user?.isImpersonating === true) {
    return Response.json({ message: 'Forbidden' }, { status: 403 })
  }
  if (!session?.user || !session.user.id) {
    return Response.json({ message: 'Forbidden' }, { status: 403 })
  }

  try {
    const account = await prisma.account.findFirst({
      select: {
        requires_refresh: true,
      },
      where: {
        userId: session.user.id,
      },
    })

    // Twitch revokes the token when the streamer changes their password, enables 2FA, or
    // removes app access. Until they sign in again, the backend drops their GSI and the bot
    // can't post, even if Dotabod is toggled on. useMaybeSignout sends them to re-link.
    const requiresRefresh = !account || account.requires_refresh === true

    return Response.json(requiresRefresh)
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
}

export const GET = withAuthentication(handler)
