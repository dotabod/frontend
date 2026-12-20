import { captureException } from '@sentry/nextjs'
import type { NextApiRequest, NextApiResponse } from 'next'

import { withMethods } from '@/lib/api-middlewares/with-methods'
import { getServerSession } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/db'

const handler = async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    const session = await getServerSession(req, res, authOptions)

    if (!session?.user || !session.user.id) {
      res.status(401).json({ message: 'Unauthorized' })
      return
    }

    // Find the user's primary linked Steam account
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
      res.status(200).json({ linked: false })
      return
    }

    // Format the accounts data
    const linkedAccounts = steamAccounts.map((account) => ({
      isPrimary: account.steam32Id === primarySteam32Id,
      name: account.name,
      steam32Id: account.steam32Id.toString(),
    }))

    res.status(200).json({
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
    res.status(500).json({ message: 'Internal server error' })
  }
}

export default withMethods(['GET'], handler)
