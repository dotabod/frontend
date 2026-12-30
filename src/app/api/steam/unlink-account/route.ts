import { captureException } from '@sentry/nextjs'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { getServerSession } from '@/lib/api/get-server-session'
import { readBody } from '@/lib/api/request'
import prisma from '@/lib/db'

export const POST = async (request: NextRequest): Promise<Response> => {
  const session = await getServerSession(request)

  if (!session?.user || !session.user.id) {
    return Response.json({ message: 'Unauthorized' }, { status: 401 })
  }

  try {
    const payload = await readBody(request)
    if (payload.error) {
      return payload.error
    }
    const body = z.object({ steam32Id: z.union([z.string(), z.number()]) }).safeParse(payload.body)
    if (!body.success || body.data.steam32Id === 0 || body.data.steam32Id === '') {
      return Response.json({ message: 'Steam32 ID is required' }, { status: 400 })
    }

    // Parse steam32Id as a number
    const parsedSteam32Id = Math.trunc(Number(body.data.steam32Id))
    if (Number.isNaN(parsedSteam32Id)) {
      return Response.json({ message: 'Invalid Steam32 ID format' }, { status: 400 })
    }

    const steamAccount = await prisma.steamAccount.findUnique({
      where: {
        steam32Id: parsedSteam32Id,
      },
    })

    if (!steamAccount) {
      return Response.json({ message: 'Steam account not found' }, { status: 404 })
    }

    const user = await prisma.user.findUnique({
      select: {
        steam32Id: true,
      },
      where: {
        id: session.user.id,
      },
    })

    // If this is the user's primary account, check if they have other accounts
    if (user?.steam32Id === parsedSteam32Id) {
      // Find another account to make primary
      const otherAccount = await prisma.steamAccount.findFirst({
        where: {
          OR: [
            { steam32Id: { not: parsedSteam32Id }, userId: session.user.id },
            { connectedUserIds: { has: session.user.id }, steam32Id: { not: parsedSteam32Id } },
          ],
        },
      })

      await prisma.user.update({
        data: {
          steam32Id: otherAccount?.steam32Id ?? null,
          updatedAt: new Date(),
        },
        where: { id: session.user.id },
      })
    }

    // If this is the main user for this account
    if (steamAccount.userId === session.user.id) {
      if (steamAccount.connectedUserIds.length > 0) {
        // Transfer ownership to the first connected user
        const [newOwnerId] = steamAccount.connectedUserIds
        const remainingUsers = steamAccount.connectedUserIds.filter((id) => id !== newOwnerId)

        await prisma.steamAccount.update({
          data: {
            connectedUserIds: remainingUsers,
            updatedAt: new Date(),
            userId: newOwnerId,
          },
          where: {
            steam32Id: parsedSteam32Id,
          },
        })
      } else {
        // No other users, delete the account
        await prisma.steamAccount.delete({
          where: {
            steam32Id: parsedSteam32Id,
          },
        })
      }
    } else {
      // This user is in the connected users list, remove them
      await prisma.steamAccount.update({
        data: {
          connectedUserIds: {
            set: steamAccount.connectedUserIds.filter((id) => id !== session.user.id),
          },
          updatedAt: new Date(),
        },
        where: {
          steam32Id: parsedSteam32Id,
        },
      })
    }

    return Response.json({
      message: 'Steam account unlinked successfully',
      success: true,
    })
  } catch (error) {
    captureException(error)
    console.error('Error unlinking Steam account:', error)
    return Response.json({ message: 'Internal server error' }, { status: 500 })
  }
}
