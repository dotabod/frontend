import { captureException } from '@sentry/nextjs'
import { detect } from 'curse-filter'
import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'

import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { withMethods } from '@/lib/api-middlewares/with-methods'
import { getServerSession } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'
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

    // Get the user's Twitch ID to use as the channel - convert to string
    const channel = session.user.twitchId

    // GET - List notable players for the user's channel
    if (req.method === 'GET') {
      const notablePlayers = await listNotablePlayers(channel)

      res.status(200).json(notablePlayers)
      return
    }

    // POST - Create a new notable player
    if (req.method === 'POST') {
      const validatedData = await createNotablePlayerSchema.parseAsync(req.body)

      // Check if player with this account_id already exists for this channel
      const existingPlayer = await findNotablePlayerByAccountId(channel, validatedData.account_id)

      if (existingPlayer) {
        res.status(409).json({ error: 'Player already exists' })
        return
      }

      // Create the new notable player
      const newPlayer = await createNotablePlayer({
        ...validatedData,
        addedBy: session.user.name,
        channel,
        createdAt: new Date(),
      })

      res.status(201).json(newPlayer)
      return
    }

    res.status(405).json({ error: 'Method not allowed' })
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: error.issues })
      return
    }

    console.error('Error in notable-players API:', error)
    captureException(error)
    res.status(500).json({ error: 'Internal server error' })
  }
}

export default withMethods(['GET', 'POST'], withAuthentication(handler))
