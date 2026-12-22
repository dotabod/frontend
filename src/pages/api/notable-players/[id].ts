import { captureException } from '@sentry/nextjs'
import { detect } from 'curse-filter'
import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'

import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { withMethods } from '@/lib/api-middlewares/with-methods'
import { getServerSession } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'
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
    .refine(async (name) => !name || !(await detect(name)), {
      error: 'Name contains inappropriate language. Please revise it.',
    }),
})

const handler = async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    const session = await getServerSession(req, res, authOptions)

    if (!session?.user || !session.user.id || !session?.user?.twitchId) {
      res.status(401).json({ error: 'Unauthorized' })
      return
    }

    const { id } = req.query
    if (id === undefined || id === '' || Array.isArray(id)) {
      res.status(400).json({ error: 'Missing player ID' })
      return
    }

    // Find the player, ensuring it belongs to the user's channel
    const player = await findNotablePlayerOwnership(session.user.twitchId, id)

    if (!player) {
      res.status(404).json({ error: 'Player not found' })
      return
    }

    // GET - Retrieve a specific notable player
    if (req.method === 'GET') {
      res.status(200).json(player)
      return
    }

    // PUT - Update a notable player
    if (req.method === 'PUT') {
      const validatedData = await updateNotablePlayerSchema.parseAsync(req.body)

      const updatedPlayer = await updateNotablePlayer(id, validatedData)

      res.status(200).json(updatedPlayer)
      return
    }

    // DELETE - Delete a notable player
    if (req.method === 'DELETE') {
      await deleteNotablePlayer(id)

      res.status(204).end()
      return
    }

    res.status(405).json({ error: 'Method not allowed' })
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: error.issues })
      return
    }

    console.error('Error in notable-players/[id] API:', error)
    captureException(error)
    res.status(500).json({ error: 'Internal server error' })
  }
}

export default withMethods(['GET', 'PUT', 'DELETE'], withAuthentication(handler))
