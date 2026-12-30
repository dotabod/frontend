import { captureException } from '@sentry/nextjs'
import { detect } from 'curse-filter'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { getServerSession } from '@/lib/api/get-server-session'
import { readBody, readQuery } from '@/lib/api/request'
import {
  deleteNotablePlayer,
  findNotablePlayerOwnership,
  updateNotablePlayer,
} from '@/lib/notable-players-db'

// Define validation schema for updating a notable player
const updateNotablePlayerSchema = z.object({
  account_id: z.coerce.number().int().positive({ error: 'Account ID must be a positive number' }),
  country_code: z.string().max(3).optional(),
  name: z
    .string()
    .min(1)
    .refine((name) => !name || !detect(name), {
      error: 'Name contains inappropriate language. Please revise it.',
    }),
})

type OwnedPlayer = NonNullable<Awaited<ReturnType<typeof findNotablePlayerOwnership>>>

const withOwnedPlayer = (
  handle: (request: NextRequest, id: string, player: OwnedPlayer) => Promise<Response>,
) =>
  withAuthentication(async (request, context) => {
    try {
      const session = await getServerSession(request)

      if (!session?.user || !session.user.id || !session?.user?.twitchId) {
        return Response.json({ error: 'Unauthorized' }, { status: 401 })
      }

      const { id } = readQuery(request, await context.params)
      if (id === undefined || id === '' || Array.isArray(id)) {
        return Response.json({ error: 'Missing player ID' }, { status: 400 })
      }

      // Find the player, ensuring it belongs to the user's channel
      const player = await findNotablePlayerOwnership(session.user.twitchId, id)

      if (!player) {
        return Response.json({ error: 'Player not found' }, { status: 404 })
      }

      return await handle(request, id, player)
    } catch (error) {
      if (error instanceof z.ZodError) {
        return Response.json({ error: error.issues }, { status: 400 })
      }

      console.error('Error in notable-players/[id] API:', error)
      captureException(error)
      return Response.json({ error: 'Internal server error' }, { status: 500 })
    }
  })

// Retrieve a specific notable player
export const GET = withOwnedPlayer(
  async (_request, _id, player) => await Promise.resolve(Response.json(player)),
)

// Update a notable player
export const PUT = withOwnedPlayer(async (request, id) => {
  const payload = await readBody(request)
  if (payload.error) {
    return payload.error
  }
  const validatedData = updateNotablePlayerSchema.parse(payload.body)
  return Response.json(await updateNotablePlayer(id, validatedData))
})

// Delete a notable player
export const DELETE = withOwnedPlayer(async (_request, id) => {
  await deleteNotablePlayer(id)
  return new Response(null, { status: 204 })
})
