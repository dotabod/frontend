import { SubscriptionStatus } from '@prisma/client'
import type { NextRequest } from 'next/server'

import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { getServerSession } from '@/lib/api/get-server-session'
import { readQuery } from '@/lib/api/request'
import prisma from '@/lib/db'
import { getTwitchTokens } from '@/lib/get-twitch-tokens'
import { providerReadSignal } from '@/lib/provider-read-signal'
import { getModeratedChannels } from '@/lib/twitch-moderated-channels'
import { GENERIC_FEATURE_TIERS, isInGracePeriod } from '@/utils/subscription'

const handler = async function handler(request: NextRequest): Promise<Response> {
  const session = await getServerSession(request)
  const { search } = readQuery(request)

  if (!session?.user || !session.user.id) {
    return Response.json({ message: 'Forbidden' }, { status: 403 })
  }

  if (session.user.isImpersonating) {
    return Response.json({ message: 'Forbidden' }, { status: 403 })
  }

  if (search !== undefined && search !== '' && session.user.role?.includes('admin') !== true) {
    return Response.json({ message: 'Forbidden' }, { status: 403 })
  }

  if (Array.isArray(search) || (search !== undefined && !search.trim())) {
    return Response.json([])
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
    return Response.json(
      users.map((user) => ({
        image: user.user.image,
        label: user.user.name,
        value: user.providerAccountId,
      })),
    )
  }

  const tokens = await getTwitchTokens(session.user.id)
  if ('error' in tokens) {
    return Response.json({ message: 'Forbidden' }, { status: 403 })
  }

  const response = await getModeratedChannels(
    tokens.providerAccountId,
    tokens.accessToken,
    providerReadSignal(),
  )

  // Handle the case where response might not be an array
  if (!Array.isArray(response)) {
    return Response.json([])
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

  return Response.json(filteredResponse)
}

export const GET = withAuthentication(handler)
