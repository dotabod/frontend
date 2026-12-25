import { captureException } from '@sentry/nextjs'
import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'

import { withMethods } from '@/lib/api-middlewares/with-methods'
import { getServerSessionForAnyStatus } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/db'
import { getTwitchTokens } from '@/lib/get-twitch-tokens'
import { providerReadSignal } from '@/lib/provider-read-signal'

const checkBan = async function checkBan(broadcasterId: string | undefined, accessToken: string) {
  if (broadcasterId === undefined || broadcasterId === '') {
    throw new Error('Broadcaster ID is required')
  }
  const checkUrl = `https://api.twitch.tv/helix/moderation/banned?broadcaster_id=${broadcasterId}&user_id=${process.env.TWITCH_BOT_PROVIDERID}`
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    'Client-Id': process.env.TWITCH_CLIENT_ID ?? '',
  }

  try {
    const checkResponse = await fetch(checkUrl, {
      headers,
      method: 'GET',
      signal: providerReadSignal(),
    })
    if (!checkResponse.ok) {
      throw new Error(`Failed to get banned info: ${checkResponse.statusText}`)
    }
    const checkData = z
      .object({ data: z.array(z.unknown()).nullish() })
      .parse(await checkResponse.json())
    if ((checkData.data?.length ?? 0) > 0) {
      return { banned: true }
    }
    return { banned: false }
  } catch (error: unknown) {
    captureException(error)
    return { error: error instanceof Error ? error.message : String(error), message: 'Error' }
  }
}

const handler = async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.status(405).json({ message: 'Method Not Allowed' })
    return
  }

  const session = await getServerSessionForAnyStatus(req, res, authOptions)

  if (!session?.user || !session.user.id) {
    res.status(403).json({ message: 'Forbidden' })
    return
  }

  try {
    const tokens = await getTwitchTokens(session.user.id)
    if ('error' in tokens) {
      res.status(403).json({ message: 'Forbidden' })
      return
    }

    const banResponse = await checkBan(tokens.providerAccountId, tokens.accessToken)

    // Also check for disable reasons related to bot bans
    const commandDisableSetting = await prisma.setting.findFirst({
      select: {
        autoDisabledAt: true,
        disableMetadata: true,
        disableReason: true,
        value: true,
      },
      where: {
        key: 'commandDisable',
        userId: session.user.id,
      },
    })

    const response = {
      ...banResponse,
      disableMetadata: commandDisableSetting?.disableMetadata,
      disableReason: commandDisableSetting?.disableReason,
      disabled: commandDisableSetting?.value === true,
      disabledAt: commandDisableSetting?.autoDisabledAt,
    }

    // A failed check also answers 200, and must not be cached.
    if (!('error' in banResponse)) {
      res.setHeader('Cache-Control', 'private, max-age=15, stale-while-revalidate=30')
    }
    res.status(200).json(response)
  } catch (error: unknown) {
    captureException(error)
    res.status(500).json({
      error: error instanceof Error ? error.message : String(error),
      message: 'Failed to get ban info',
    })
  }
}

export default withMethods(['GET'], handler)
