import { captureException } from '@sentry/nextjs'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { getServerSession } from '@/lib/api/get-server-session'
import { getTwitchTokens } from '@/lib/get-twitch-tokens'

class HelixStatusError extends Error {
  constructor(status: number) {
    super(`Twitch moderators check failed: ${status}`)
    this.name = 'HelixStatusError'
  }
}

// In-memory TTL cache so multiple dashboard tabs / rapid polling don't multiply Twitch
// Helix traffic. Per-pod cache; fine as a soft rate-limiter. 60s in either state keeps
// The dashboard responsive to real mod / unmod events without hammering helix.
const CACHE_TTL_MS = 60 * 1000
const cache = new Map<string, { modded: boolean; expiresAt: number }>()

const isModerator = async function isModerator(
  broadcasterId: string,
  accessToken: string,
): Promise<boolean> {
  const botProviderId = process.env.TWITCH_BOT_PROVIDERID
  if (botProviderId === undefined || botProviderId === '') {
    throw new Error('TWITCH_BOT_PROVIDERID is not set')
  }

  const url = `https://api.twitch.tv/helix/moderation/moderators?broadcaster_id=${broadcasterId}&user_id=${botProviderId}`
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Client-Id': process.env.TWITCH_CLIENT_ID ?? '',
    },
    method: 'GET',
  })

  if (!response.ok) {
    throw new HelixStatusError(response.status)
  }
  const body = z.object({ data: z.unknown().optional() }).parse(await response.json())
  return Array.isArray(body.data) && body.data.length > 0
}

const handler = async function handler(request: NextRequest): Promise<Response> {
  const session = await getServerSession(request)
  if (!session?.user || !session.user.id) {
    return Response.json({ message: 'Unauthorized' }, { status: 401 })
  }

  const userId = session.user.id
  const cached = cache.get(userId)
  if (cached && cached.expiresAt > Date.now()) {
    return Response.json({ modded: cached.modded })
  }

  try {
    const { providerAccountId = '', accessToken = '', error } = await getTwitchTokens(userId)
    if (Boolean(error) || !providerAccountId || !accessToken) {
      return Response.json({ modded: false, reason: 'no_twitch_token' })
    }
    const modded = await isModerator(providerAccountId, accessToken)
    cache.set(userId, { expiresAt: Date.now() + CACHE_TTL_MS, modded })
    return Response.json({ modded })
  } catch (error) {
    // 401/403/404 from helix are expected user states (no scopes, deleted broadcaster) —
    // Log to Sentry only for unexpected failures so we keep the signal high.
    if (!(error instanceof HelixStatusError)) {
      captureException(error)
    }
    return Response.json({ modded: false, reason: 'check_failed' })
  }
}

// oxlint-disable-next-line react-doctor/nextjs-no-side-effect-in-get-handler -- It only fills an in-memory cache of a read.
export const GET = withAuthentication(handler)
