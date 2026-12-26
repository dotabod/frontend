import { GraphQLClient } from 'graphql-request'
import type { NextApiRequest, NextApiResponse } from 'next'

import type { EmoteSetResponse, SevenTVUserResponse } from '@/lib/7tv'
import { get7TVUser } from '@/lib/7tv'
import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { withMethods } from '@/lib/api-middlewares/with-methods'
import { getServerSession } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'
import { CHANGE_EMOTE_IN_SET, GET_EMOTE_SET_FOR_CARD } from '@/lib/gql'
import { reportError } from '@/lib/report-error'
import { emotesRequired } from '@/lib/required-emotes'
import { getSubscription } from '@/lib/server/get-subscription'
import { canAccessFeature } from '@/utils/subscription'

const isMissingPermission = (cause: unknown) =>
  cause instanceof Error && cause.message.includes('LACKING_PRIVILEGES')

const updateActiveSet = async function updateActiveSet(
  client: GraphQLClient,
  stvResponse: SevenTVUserResponse,
  res: NextApiResponse,
) {
  try {
    // Add to the channel's active set. Creating and assigning a separate set changes the
    // Streamer's visible 7TV emotes.
    const activeEmoteSetId = stvResponse.emote_set?.id

    if (activeEmoteSetId === undefined || activeEmoteSetId === '') {
      console.error('7TV user does not have an active emote set:', stvResponse)
      res.status(400).json({ message: 'No active 7TV emote set found' })
      return
    }

    console.log('Checking existing emotes in the active emote set...')
    const userEmoteSet = await client.request<EmoteSetResponse>(GET_EMOTE_SET_FOR_CARD, {
      id: activeEmoteSetId,
      limit: 100,
    })
    const existingEmoteNames = new Set(userEmoteSet.emoteSet.emotes.map((e) => e.name))
    const emotesAlreadyInSet = emotesRequired.every((emote) => existingEmoteNames.has(emote.label))

    if (emotesAlreadyInSet) {
      res.status(200).json({ message: 'Emote set already updated' })
      return
    }

    console.log('Adding emotes to emote set...')
    const failedEmotes: { name: string; error: unknown }[] = []
    await Promise.all(
      emotesRequired.map(async (emote, _index) => {
        try {
          console.log(`Adding emote ${emote.label}...`)
          await client.request(CHANGE_EMOTE_IN_SET, {
            action: 'ADD',
            emote_id: emote.id,
            id: activeEmoteSetId,
            name: emote.label,
          })
          console.log(`Successfully added emote ${emote.label}`)
        } catch (error) {
          console.error(`Error adding emote ${emote.label}:`, error)
          failedEmotes.push({ error, name: emote.label })
        }
      }),
    )
    console.log('Verifying emote set update...')

    const updatedEmoteSet = await client.request<EmoteSetResponse>(GET_EMOTE_SET_FOR_CARD, {
      id: activeEmoteSetId,
      limit: 100,
    })
    const updatedNames = new Set(updatedEmoteSet.emoteSet.emotes.map((emote) => emote.name))
    const missingEmotes = emotesRequired.flatMap(({ label }) =>
      updatedNames.has(label) ? [] : [label],
    )

    if (missingEmotes.length > 0) {
      // Only the streamer can fix this, by making Dotabod an editor on 7TV.
      if (failedEmotes.some(({ error }) => isMissingPermission(error))) {
        res.status(403).json({ message: 'Dotabod is not an editor on 7TV', missingEmotes })
        return
      }
      reportError('Failed to add 7TV emotes', failedEmotes[0]?.error, {
        missing: missingEmotes.length,
      })
      res.status(500).json({
        failedEmotes: failedEmotes.map((f) => ({
          error: String(f.error),
          name: f.name,
        })),
        message: 'Failed to add some emotes',
        missingEmotes,
      })
      return
    }

    console.log('Emote set update verified successfully')
    res.status(200).json({ message: 'Emote set updated successfully' })
  } catch (error) {
    if (error instanceof Error && error.message) {
      reportError('7TV emote set request failed', error)
      res.status(403).json({ message: error.message })
      return
    }
    throw error
  }
}

// Streamers without a 7TV account are expected. Anything else means 7TV itself failed.
const reportLookupFailure = (cause: unknown) => {
  if (!(cause instanceof Error && cause.message === '7tv user not found')) {
    reportError('7TV user lookup failed', cause)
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
  const { hasAccess } = canAccessFeature('auto7TV', subscription)

  if (!hasAccess) {
    res.status(403).json({ message: 'Forbidden' })
    return
  }

  const { twitchId } = session.user

  if (!twitchId) {
    res.status(400).json({ message: 'Twitch ID is required' })
    return
  }

  if (emotesRequired.length === 0) {
    res.status(400).json({ message: 'No emotes defined for addition' })
    return
  }

  try {
    const client = new GraphQLClient('https://7tv.io/v3/gql', {
      headers: {
        Authorization: `Bearer ${process.env.SEVENTV_AUTH}`,
      },
    })

    if ((process.env.SEVENTV_AUTH ?? '') === '') {
      reportError('SEVENTV_AUTH environment variable is not set', null)
      res.status(500).json({ message: 'Server configuration error' })
      return
    }

    let stvResponse: SevenTVUserResponse | null = null
    try {
      stvResponse = await get7TVUser(twitchId)
    } catch (error) {
      reportLookupFailure(error)
      res.status(404).json({ message: '7TV user not found' })
      return
    }

    // Check if stvResponse is valid
    if (!stvResponse?.user) {
      console.error('Failed to get 7TV user:', stvResponse)
      res.status(404).json({ message: '7TV user not found' })
      return
    }

    await updateActiveSet(client, stvResponse, res)
  } catch (error) {
    reportError('Failed to update the 7TV emote set', error)
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    const errorStack = error instanceof Error ? error.stack : undefined
    res.status(500).json({
      error: errorMessage,
      message: 'Internal server error',
      stack: process.env.VERCEL_ENV === 'production' ? undefined : errorStack,
    })
  }
}

export default withMethods(['GET'], withAuthentication(handler))
