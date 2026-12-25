import { captureException } from '@sentry/nextjs'
import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'

import { withMethods } from '@/lib/api-middlewares/with-methods'
import { getServerSession } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'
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

const handler = async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)

  if (!session?.user || !session.user.id) {
    res.status(500).end()
    return
  }

  if (req.method !== 'GET') {
    res.status(500).end()
    return
  }

  const steamIds = req.query.ids

  try {
    // Fetch the XML data for the user's Steam profile
    const response = await fetch(
      `http://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${
        process.env.STEAM_WEB_API
      }&steamids=${
        Array.isArray(steamIds) ? steamIds.map(convertSteam32To64).join(',') : steamIds
      }`,
      { signal: providerReadSignal() },
    )

    if (!response.ok) {
      throw new Error(`Steam profile request failed: ${response.status}`)
    }

    const json = playerSummaries.parse(await response.json())
    // Return an array of avatars for each steam id from the input

    res.status(200).json({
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

    // Return the error message
    res.status(500).end()
  }
}

export default withMethods(['GET'], handler)
