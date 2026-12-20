import { captureException } from '@sentry/nextjs'
import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'

import { withMethods } from '@/lib/api-middlewares/with-methods'
import { getServerSession } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/db'

const handler = async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)

  if (!session?.user || !session.user.id) {
    res.status(401).json({ message: 'Unauthorized' })
    return
  }

  try {
    const body = z.object({ steam32Id: z.union([z.string(), z.number()]) }).safeParse(req.body)
    if (!body.success || body.data.steam32Id === 0 || body.data.steam32Id === '') {
      res.status(400).json({ message: 'Steam32 ID is required' })
      return
    }

    // Parse steam32Id as a number
    const parsedSteam32Id = Math.trunc(Number(body.data.steam32Id))
    if (Number.isNaN(parsedSteam32Id)) {
      res.status(400).json({ message: 'Invalid Steam32 ID format' })
      return
    }

    // Verify that this account is linked to the user
    const steamAccount = await prisma.steamAccount.findFirst({
      where: {
        OR: [{ userId: session.user.id }, { connectedUserIds: { has: session.user.id } }],
        steam32Id: parsedSteam32Id,
      },
    })

    if (!steamAccount) {
      res.status(404).json({ message: 'Steam account not found or not linked to this user' })
      return
    }

    // Update the user record to set this account as primary
    await prisma.user.update({
      data: {
        steam32Id: parsedSteam32Id,
        updatedAt: new Date(),
      },
      where: {
        id: session.user.id,
      },
    })

    res.status(200).json({
      message: 'Primary Steam account updated successfully',
      steam32Id: parsedSteam32Id.toString(),
      success: true,
    })
  } catch (error) {
    captureException(error)
    console.error('Error setting primary Steam account:', error)
    res.status(500).json({ message: 'Internal server error' })
  }
}

export default withMethods(['POST'], handler)
