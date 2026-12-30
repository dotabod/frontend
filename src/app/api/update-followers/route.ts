import { captureException } from '@sentry/nextjs'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { getServerSession } from '@/lib/api/get-server-session'
import prisma from '@/lib/db'
import { getTwitchTokens } from '@/lib/get-twitch-tokens'
import { providerReadSignal } from '@/lib/provider-read-signal'

const fetchFollowerCount = async function fetchFollowerCount(
  providerAccountId: string,
  accessToken: string,
) {
  const url = `https://api.twitch.tv/helix/channels/followers?broadcaster_id=${Number(
    providerAccountId,
  )}`
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    'Client-Id': process.env.TWITCH_CLIENT_ID ?? '',
  }

  try {
    const response = await fetch(url, { headers, signal: providerReadSignal() })
    if (!response.ok) {
      throw new Error(
        `Failed to fetch followers for providerAccountId ${providerAccountId}: ${response.statusText}`,
      )
    }
    const data = z.object({ total: z.number() }).parse(await response.json())
    return data.total
  } catch (error) {
    captureException(error)
    return null
  }
}

const updateFollows = async function updateFollows(userId: string) {
  const { providerAccountId = '', accessToken = '', error } = await getTwitchTokens(userId)
  if (Boolean(error) || !providerAccountId || !accessToken) {
    return
  }

  const totalFollowerCount = await fetchFollowerCount(providerAccountId, accessToken)

  if (totalFollowerCount === null) {
    // Console.log(`Failed to update followers for user ${user.name}`)
    // Do nothing
  } else {
    await prisma.user.update({
      data: { followers: totalFollowerCount, updatedAt: new Date() },
      where: { id: userId },
    })
    console.log(`Updated followers for user ${userId} to ${totalFollowerCount}`)
  }
}

const handler = async function handler(request: NextRequest): Promise<Response> {
  const session = await getServerSession(request)
  if (session?.user?.isImpersonating === true) {
    return Response.json({ message: 'Forbidden' }, { status: 403 })
  }
  if (!session?.user || !session.user.id) {
    return new Response(null, { status: 403 })
  }

  try {
    await updateFollows(session.user.id)
    return new Response('Followers updated successfully', { status: 200 })
  } catch (error) {
    captureException(error)
    console.error('Failed to update followers:', error)
    return new Response('Failed to update followers', { status: 500 })
  }
}

// oxlint-disable-next-line react-doctor/nextjs-no-side-effect-in-get-handler -- The dashboard has always called this with GET. It only refreshes the signed-in streamer's own count.
export const GET = withAuthentication(handler)
