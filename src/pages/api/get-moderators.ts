import { captureException } from '@sentry/nextjs'
import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'

import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { withMethods } from '@/lib/api-middlewares/with-methods'
import { getServerSession } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'
import { getTwitchTokens } from '@/lib/get-twitch-tokens'
import { providerReadSignal } from '@/lib/provider-read-signal'
import { getSubscription } from '@/lib/server/get-subscription'
import { canAccessFeature } from '@/utils/subscription'

const TWITCH_MODERATED_CHANNELS_URL = 'https://api.twitch.tv/helix/moderation/moderators'

const moderatorPage = z.object({
  data: z
    .array(
      z.looseObject({
        user_id: z.string(),
        user_login: z.string(),
        user_name: z.string(),
      }),
    )
    .optional(),
  pagination: z.object({ cursor: z.string().optional() }).optional(),
})

type Moderator = NonNullable<z.infer<typeof moderatorPage>['data']>[number]

const fetchModerators = async function fetchModerators(
  userId: string,
  accessToken: string,
  signal: AbortSignal,
  after?: string,
): Promise<Moderator[]> {
  const url = new URL(TWITCH_MODERATED_CHANNELS_URL)
  url.searchParams.append('broadcaster_id', userId)
  url.searchParams.append('first', '100')
  if (after !== undefined && after !== '') {
    url.searchParams.append('after', after)
  }

  const response = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Client-Id': process.env.TWITCH_CLIENT_ID ?? '',
    },
    method: 'GET',
    signal,
  })

  if (!response.ok) {
    throw new Error(`Failed to fetch moderated channels: ${response.statusText}`)
  }

  const page = moderatorPage.parse(await response.json())
  const moderators = page.data ?? []
  const cursor = page.pagination?.cursor
  if (cursor === undefined || cursor === '') {
    return moderators
  }
  return [...moderators, ...(await fetchModerators(userId, accessToken, signal, cursor))]
}

export const getModerators = async function getModerators(
  userId: string | undefined,
  accessToken: string,
) {
  if (userId === undefined || userId === '') {
    throw new Error('User ID is required')
  }

  try {
    // One limit for all pages, since they load one after another.
    return await fetchModerators(userId, accessToken, providerReadSignal())
  } catch (error: unknown) {
    const err = error instanceof Error ? error : new Error(String(error))
    captureException(err)
    console.error('Failed to get moderated channels:', err)
    return { error: err.message, message: 'Failed to get moderated channels' }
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
  const tierAccess = canAccessFeature('managers', subscription)

  if (!tierAccess.hasAccess) {
    res.status(403).json({
      error: true,
      message: 'This feature requires a subscription',
    })
    return
  }

  const tokens = await getTwitchTokens(session.user.id)
  if ('error' in tokens) {
    res.status(403).json({ message: 'Forbidden' })
    return
  }
  const response = await getModerators(tokens.providerAccountId, tokens.accessToken)
  res.status(200).json(response)
}

export default withMethods(['GET'], withAuthentication(handler))
