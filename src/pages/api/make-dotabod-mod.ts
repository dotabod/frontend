import { captureException } from '@sentry/nextjs'
import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'

import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { withMethods } from '@/lib/api-middlewares/with-methods'
import { getServerSession } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'
import { getTwitchTokens } from '@/lib/get-twitch-tokens'
import { getSubscription } from '@/lib/server/get-subscription'
import { canAccessFeature } from '@/utils/subscription'

const addModerator = async function addModerator(
  broadcasterId: string | undefined,
  accessToken: string,
) {
  if (broadcasterId === undefined || broadcasterId === '') {
    throw new Error('Broadcaster ID is required')
  }

  const checkUrl = `https://api.twitch.tv/helix/moderation/moderators?broadcaster_id=${broadcasterId}&user_id=${process.env.TWITCH_BOT_PROVIDERID}`
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    'Client-Id': process.env.TWITCH_CLIENT_ID ?? '',
  }

  try {
    // Check if the user is already a moderator
    const checkResponse = await fetch(checkUrl, { headers, method: 'GET' })
    if (!checkResponse.ok) {
      throw new Error(`Failed to get moderators: ${checkResponse.statusText}`)
    }
    const checkData = z
      .object({ data: z.array(z.unknown()).nullish() })
      .parse(await checkResponse.json())
    if ((checkData.data?.length ?? 0) > 0) {
      // The user is already a moderator
      return { message: 'User is already a moderator', status: 'OK' }
    }

    // If the user is not a moderator, add them as a moderator
    const url = `https://api.twitch.tv/helix/moderation/moderators?broadcaster_id=${broadcasterId}&user_id=${process.env.TWITCH_BOT_PROVIDERID}`
    const response = await fetch(url, { headers, method: 'POST' })
    if (!response.ok) {
      throw new Error(`Failed to add moderator: ${response.statusText}`)
    }
    return response.status === 204
      ? { message: 'Added Dotabod as moderator', status: 'OK' }
      : undefined
  } catch (error: unknown) {
    captureException(error)
    console.error(error)
    // Handle error gracefully
    return {
      error: error instanceof Error ? error.message : String(error),
      message: 'Error',
      status: 'ERROR',
    }
  }
}

const handler = async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (session?.user?.isImpersonating === true) {
    res.status(403).json({ message: 'Forbidden' })
    return
  }
  if (!session?.user || !session.user.id) {
    res.status(403).json({ message: 'Forbidden' })
    return
  }

  const subscription = await getSubscription(session.user.id)
  const { hasAccess } = canAccessFeature('autoModerator', subscription)

  if (!hasAccess) {
    res.status(403).json({ message: 'Forbidden' })
    return
  }

  try {
    const tokens = await getTwitchTokens(session.user.id)
    if ('error' in tokens) {
      res.status(403).json({ message: 'Forbidden' })
      return
    }
    const response = await addModerator(tokens.providerAccountId, tokens.accessToken)
    res.status(200).json(response)
  } catch (error: unknown) {
    captureException(error)
    console.error('Failed to update mod:', error)
    res.status(500).json({
      error: error instanceof Error ? error.message : String(error),
      message: 'Failed to update mod',
    })
  }
}

export default withMethods(['GET'], withAuthentication(handler))
