import { captureException } from '@sentry/nextjs'
import type { NextRequest } from 'next/server'

import { getServerSession } from '@/lib/api/get-server-session'
import prisma from '@/lib/db'

export const GET = async (request: NextRequest): Promise<Response> => {
  try {
    const session = await getServerSession(request)

    if (!session?.user || !session.user.id) {
      return Response.json({ message: 'Unauthorized' }, { status: 401 })
    }

    const user = await prisma.user.findUnique({
      select: {
        steam32Id: true,
      },
      where: {
        id: session.user.id,
      },
    })

    const primarySteam32Id = user?.steam32Id

    // Get all Steam accounts linked to this user
    // This includes both primary and secondary accounts
    const steamAccounts = await prisma.steamAccount.findMany({
      select: {
        name: true,
        steam32Id: true,
        userId: true,
      },
      where: {
        OR: [{ userId: session.user.id }, { connectedUserIds: { has: session.user.id } }],
      },
    })

    if (steamAccounts.length === 0) {
      return Response.json({ linked: false })
    }

    const linkedAccounts = steamAccounts.map((account) => ({
      isPrimary: account.steam32Id === primarySteam32Id,
      name: account.name,
      steam32Id: account.steam32Id.toString(),
    }))

    return Response.json({
      accounts: linkedAccounts,
      linked: true,
      primaryAccount:
        primarySteam32Id !== undefined && primarySteam32Id !== null && primarySteam32Id !== 0
          ? {
              profileData: {
                id: primarySteam32Id.toString(),
                name:
                  steamAccounts.find((a) => a.steam32Id === primarySteam32Id)?.name ?? 'Unknown',
              },
              steam32Id: primarySteam32Id.toString(),
            }
          : null,
    })
  } catch (error) {
    captureException(error)
    console.error('Error fetching linked Steam accounts:', error)
    return Response.json({ message: 'Internal server error' }, { status: 500 })
  }
}
