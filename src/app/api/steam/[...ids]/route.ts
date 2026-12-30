import { captureException } from '@sentry/nextjs'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { getServerSession } from '@/lib/api/get-server-session'
import { providerReadSignal } from '@/lib/provider-read-signal'

const playerSummaries = z
  .object({
    response: z
      .object({
        players: z.array(
          z.object({ avatarfull: z.string(), personaname: z.string(), steamid: z.string() }),
        ),
      })
      .nullish(),
  })
  .nullish()

const convertSteam32To64 = function convertSteam32To64(steam32Id: string | number) {
  return BigInt(steam32Id) + 76_561_197_960_265_728n
}

export const GET = async (
  request: NextRequest,
  context: { params: Promise<{ ids: string[] }> },
): Promise<Response> => {
  const session = await getServerSession(request)

  if (!session?.user || !session.user.id) {
    return new Response(null, { status: 500 })
  }

  const { ids } = await context.params

  try {
    const response = await fetch(
      `http://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${
        process.env.STEAM_WEB_API
      }&steamids=${ids.map(convertSteam32To64).join(',')}`,
      { signal: providerReadSignal() },
    )

    if (!response.ok) {
      throw new Error(`Steam profile request failed: ${response.status}`)
    }

    const json = playerSummaries.parse(await response.json())
    return Response.json({
      data:
        json?.response?.players.map((player) => ({
          avatar: player.avatarfull,
          id: `${BigInt(player.steamid) - 76_561_197_960_265_728n}`,
          name: player.personaname,
        })) ?? [],
    })
  } catch (error) {
    captureException(error)
    console.error(error)

    return new Response(null, { status: 500 })
  }
}
