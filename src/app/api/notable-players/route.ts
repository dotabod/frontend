import { captureException } from '@sentry/nextjs'
import { detect } from 'curse-filter'
import type { Session } from 'next-auth'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { getServerSession } from '@/lib/api/get-server-session'
import { readBody } from '@/lib/api/request'
import {
  createNotablePlayer,
  findNotablePlayerByAccountId,
  listNotablePlayers,
} from '@/lib/notable-players-db'

// Define validation schema for creating a notable player
const createNotablePlayerSchema = z.object({
  account_id: z.coerce.number().int().positive({ error: 'Account ID must be a positive number' }),
  country_code: z.string().max(3).optional(),
  name: z
    .string()
    .min(1)
    .refine((name) => !name || !detect(name), {
      error: 'Name contains inappropriate language. Please revise it.',
    }),
})

const withUser = (handle: (request: NextRequest, user: Session['user']) => Promise<Response>) =>
  withAuthentication(async (request) => {
    try {
      const session = await getServerSession(request)

      if (!session?.user || !session.user.id || !session?.user?.twitchId) {
        return Response.json({ error: 'Unauthorized' }, { status: 401 })
      }

      return await handle(request, session.user)
    } catch (error) {
      if (error instanceof z.ZodError) {
        return Response.json({ error: error.issues }, { status: 400 })
      }

      console.error('Error in notable-players API:', error)
      captureException(error)
      return Response.json({ error: 'Internal server error' }, { status: 500 })
    }
  })

// List notable players for the user's channel
export const GET = withUser(async (_request, user) =>
  Response.json(await listNotablePlayers(user.twitchId)),
)

// Create a new notable player
export const POST = withUser(async (request, user) => {
  // The user's Twitch ID is the channel
  const channel = user.twitchId
  const payload = await readBody(request)
  if (payload.error) {
    return payload.error
  }
  const validatedData = createNotablePlayerSchema.parse(payload.body)

  // Check if player with this account_id already exists for this channel
  const existingPlayer = await findNotablePlayerByAccountId(channel, validatedData.account_id)

  if (existingPlayer) {
    return Response.json({ error: 'Player already exists' }, { status: 409 })
  }

  // Create the new notable player
  const newPlayer = await createNotablePlayer({
    ...validatedData,
    addedBy: user.name,
    channel,
    createdAt: new Date(),
  })

  return Response.json(newPlayer, { status: 201 })
})
