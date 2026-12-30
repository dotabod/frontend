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

    const steamAccount = await prisma.steamAccount.findFirst({
      where: {
        OR: [{ userId: session.user.id }, { connectedUserIds: { has: session.user.id } }],
        steam32Id: parsedSteam32Id,
      },
    })

    if (!steamAccount) {
      return Response.json(
        { message: 'Steam account not found or not linked to this user' },
        { status: 404 },
      )
    }

    await prisma.user.update({
      data: {
        steam32Id: parsedSteam32Id,
        updatedAt: new Date(),
      },
      where: {
        id: session.user.id,
      },
    })

    return Response.json({
      message: 'Primary Steam account updated successfully',
      steam32Id: parsedSteam32Id.toString(),
      success: true,
    })
  } catch (error) {
    captureException(error)
    console.error('Error setting primary Steam account:', error)
    return Response.json({ message: 'Internal server error' }, { status: 500 })
  }
}
