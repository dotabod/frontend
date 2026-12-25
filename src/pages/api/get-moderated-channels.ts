import { SubscriptionStatus } from '@prisma/client'
import type { NextApiRequest, NextApiResponse } from 'next'

import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { withMethods } from '@/lib/api-middlewares/with-methods'
import { getServerSession } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/db'
import { getTwitchTokens } from '@/lib/get-twitch-tokens'
import { providerReadSignal } from '@/lib/provider-read-signal'
import { getModeratedChannels } from '@/lib/twitch-moderated-channels'
import { GENERIC_FEATURE_TIERS, isInGracePeriod } from '@/utils/subscription'

const handler = async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  const { search } = req.query

  if (!session?.user || !session.user.id) {
    res.status(403).json({ message: 'Forbidden' })
    return
  }

  if (session.user.isImpersonating) {
    res.status(403).json({ message: 'Forbidden' })
    return
  }

  if (search !== undefined && search !== '' && session.user.role?.includes('admin') !== true) {
    res.status(403).json({ message: 'Forbidden' })
    return
  }

  if (Array.isArray(search) || (search !== undefined && !search.trim())) {
    res.status(200).json([])
    return
  }

  if (search !== undefined) {
    const users = await prisma.account.findMany({
      select: {
        providerAccountId: true,
        user: {
          select: {
            image: true,
            name: true,
          },
        },
      },
      take: 10,
      where: {
        OR: [
          { providerAccountId: { contains: search.toLowerCase().trim() } },
          { user: { name: { contains: search.toLowerCase().trim() } } },
        ],
      },
    })
    res.status(200).json(
      users.map((user) => ({
        image: user.user.image,
        label: user.user.name,
        value: user.providerAccountId,
      })),
    )
    return
  }

  const tokens = await getTwitchTokens(session.user.id)
  if ('error' in tokens) {
    res.status(403).json({ message: 'Forbidden' })
    return
  }

  const response = await getModeratedChannels(
    tokens.providerAccountId,
    tokens.accessToken,
    providerReadSignal(),
  )

  // Handle the case where response might not be an array
  if (!Array.isArray(response)) {
    res.status(200).json([])
    return
  }

  let filteredResponse = response
  // Filter response to only include channels with required tier
  if (!isInGracePeriod()) {
    // Get channels that have the required tier
    const eligibleChannels = await prisma.account.findMany({
      select: {
        providerAccountId: true,
      },
      where: {
        user: {
          subscription: {
            some: {
              status: {
                in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING],
              },
              tier: GENERIC_FEATURE_TIERS.managers,
            },
          },
        },
      },
    })

    const eligibleChannelIds = new Set(eligibleChannels.map((c) => c.providerAccountId))
    filteredResponse = response.filter((channel) =>
      eligibleChannelIds.has(channel.providerAccountId),
    )
  }

  res.status(200).json(filteredResponse)
}

export default withMethods(['GET'], withAuthentication(handler))
