import { captureException } from '@sentry/nextjs'
import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'

import { withMethods } from '@/lib/api-middlewares/with-methods'
import { getServerSession } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/db'

const steamVerifySchema = z.object({
  name: z.string().optional(),
  steam32Id: z.string().transform((val) => Math.trunc(Number(val))),
})

const handler = async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)

  if (!session?.user || !session.user.id) {
    res.status(401).json({ message: 'Unauthorized' })
    return
  }

  if (req.method === 'POST') {
    try {
      const body = steamVerifySchema.parse(req.body)

      // Check if a SteamAccount with this steam32Id already exists
      const existingSteamAccount = await prisma.steamAccount.findUnique({
        where: {
          steam32Id: body.steam32Id,
        },
      })

      if (existingSteamAccount) {
        // If it exists but belongs to a different user, link it to the current user as well
        if (existingSteamAccount.userId !== session.user.id) {
          await prisma.steamAccount.update({
            data: {
              connectedUserIds: {
                push: session.user.id,
              },
              updatedAt: new Date(),
            },
            where: {
              steam32Id: body.steam32Id,
            },
          })
        }

        res.status(200).json({
          existingAccount: true,
          message: 'Steam account already linked to your profile',
          steam32Id: body.steam32Id,
        })
        return
      }

      const steamAccount = await prisma.$transaction(async (tx) => {
        const created = await tx.steamAccount.create({
          data: {
            name: body.name,
            steam32Id: body.steam32Id,
            userId: session.user.id,
          },
        })

        await tx.user.update({
          data: {
            steam32Id: body.steam32Id,
            updatedAt: new Date(),
          },
          where: {
            id: session.user.id,
          },
        })

        return created
      })

      res.status(200).json({
        existingAccount: false,
        message: 'Steam account linked successfully',
        steamAccount,
      })
      return
    } catch (error) {
      captureException(error)
      console.error('Error saving Steam ID:', error)

      if (error instanceof z.ZodError) {
        res.status(400).json({ errors: error.issues, message: 'Invalid request data' })
        return
      }

      res.status(500).json({ message: 'Internal server error' })
      return
    }
  }

  res.status(405).json({ message: 'Method not allowed' })
}

export default withMethods(['POST'], handler)
