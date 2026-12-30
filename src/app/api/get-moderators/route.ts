import { captureException } from '@sentry/nextjs'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { getServerSession } from '@/lib/api/get-server-session'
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

const getModerators = async function getModerators(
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

const handler = async function handler(request: NextRequest): Promise<Response> {
  const session = await getServerSession(request)

  if (session?.user?.isImpersonating === true) {
    return Response.json({ message: 'Forbidden' }, { status: 403 })
  }

  if (!session?.user || !session.user.id) {
    return Response.json({ message: 'Forbidden' }, { status: 403 })
  }

  const subscription = await getSubscription(session.user.id)
  const tierAccess = canAccessFeature('managers', subscription)

  if (!tierAccess.hasAccess) {
    return Response.json(
      {
        error: true,
        message: 'This feature requires a subscription',
      },
      { status: 403 },
    )
  }

  const tokens = await getTwitchTokens(session.user.id)
  if ('error' in tokens) {
    return Response.json({ message: 'Forbidden' }, { status: 403 })
  }
  const response = await getModerators(tokens.providerAccountId, tokens.accessToken)
  return Response.json(response)
}

export const GET = withAuthentication(handler)
