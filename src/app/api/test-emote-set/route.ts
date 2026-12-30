import { captureException, withScope } from '@sentry/nextjs'
import type { GraphQLClient } from 'graphql-request'
import type { NextRequest } from 'next/server'

import { create7TVClient, get7TVUser } from '@/lib/7tv'
import { CHANGE_EMOTE_IN_SET, GET_EMOTE_SET_EMOTE_NAMES } from '@/lib/gql'

const TEST_EMOTE_ID = '60ae4ec30e35477634988c18'
const TEST_EMOTE_NAME = 'DOTABOD_TEST'

interface EmoteSetNamesResponse {
  emoteSet: {
    emotes: { name: string }[]
  }
}

const changeTestEmote = async function changeTestEmote(
  client: GraphQLClient,
  emoteSetId: string,
  action: 'ADD' | 'REMOVE',
) {
  await client.request(CHANGE_EMOTE_IN_SET, {
    action,
    emote_id: TEST_EMOTE_ID,
    id: emoteSetId,
    name: TEST_EMOTE_NAME,
  })
}

// Reads only the emote names: the full set is several megabytes, and 7TV can take 20 seconds
// to send it.
const hasTestEmote = async function hasTestEmote(client: GraphQLClient, emoteSetId: string) {
  const { emoteSet } = await client.request<EmoteSetNamesResponse>(GET_EMOTE_SET_EMOTE_NAMES, {
    id: emoteSetId,
  })
  return emoteSet.emotes.some((emote) => emote.name === TEST_EMOTE_NAME)
}

const testEmoteSet = async function testEmoteSet(
  twitchId: string,
  authToken: string,
): Promise<Response> {
  const client = create7TVClient(authToken)
  let userId = 'N/A'
  let activeEmoteSetId = 'N/A'
  // Set before the add is sent, so the finally block removes the test emote whenever it might be
  // in the set: an add that times out can still land, and an add that fails because an earlier
  // run left the emote behind clears the way for the next run.
  let testEmoteMayBeInSet = false

  try {
    const stvResponse = await get7TVUser(twitchId)
    userId = stvResponse.user?.id ?? ''
    const setId = stvResponse.emote_set?.id
    activeEmoteSetId = setId ?? 'N/A'

    if (setId === undefined || setId === '') {
      throw new Error('No active 7TV emote set found')
    }

    console.log('Adding test emote to active emote set...')
    testEmoteMayBeInSet = true
    await changeTestEmote(client, setId, 'ADD')

    console.log('Verifying test emote addition...')
    if (!(await hasTestEmote(client, setId))) {
      throw new Error(`Emote ${TEST_EMOTE_NAME} not found in set`)
    }

    console.log('Removing test emote from active emote set...')
    await changeTestEmote(client, setId, 'REMOVE')
    testEmoteMayBeInSet = false

    console.log('Emote set write test completed successfully')

    return Response.json({ message: 'Emote set test completed successfully' })
  } catch (error: unknown) {
    console.error('Error during emote set test:', error)
    withScope((scope) => {
      scope.setTag('test-related', 'true')
      scope.setContext('testDetails', {
        emoteSetId: activeEmoteSetId,
        twitchId,
        userId,
      })
      captureException(error)
    })
    const errorMessage = error instanceof Error ? error.message : String(error)
    return Response.json({ error: errorMessage, message: 'Internal server error' }, { status: 500 })
  } finally {
    if (testEmoteMayBeInSet && activeEmoteSetId !== 'N/A') {
      try {
        await changeTestEmote(client, activeEmoteSetId, 'REMOVE')
      } catch (error) {
        console.error(`Failed to remove test emote from set ID ${activeEmoteSetId}:`, error)
        captureException(error)
      }
    }
  }
}

export const GET = async (request: NextRequest): Promise<Response> => {
  const authHeader = request.headers.get('authorization')
  const cronSecret = process.env.CRON_SECRET ?? ''
  if (
    process.env.NODE_ENV !== 'development' &&
    process.env.VERCEL_ENV !== 'development' &&
    (!cronSecret || authHeader !== `Bearer ${cronSecret}`)
  ) {
    return Response.json({ success: false }, { status: 401 })
  }

  const twitchId = process.env.CRON_TWITCH_ID ?? ''

  if (!twitchId) {
    console.log('No Twitch ID found')
    return Response.json({ message: 'Forbidden' }, { status: 403 })
  }

  const authToken = process.env.SEVENTV_AUTH ?? ''
  if (!authToken) {
    console.log('No 7TV auth token found')
    return Response.json({ message: 'Server configuration error' }, { status: 500 })
  }

  return await testEmoteSet(twitchId, authToken)
}
