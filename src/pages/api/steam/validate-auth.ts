import { captureException } from '@sentry/nextjs'
import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'

import { withMethods } from '@/lib/api-middlewares/with-methods'
import { getServerSession } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/db'

// Constants for OpenID verification
const STEAM_OPENID_URL = 'https://steamcommunity.com/openid/login'

// Steam may sign extra fields, which must be forwarded along with the required fields.
const openIdParams = z
  .object({
    'openid.claimed_id': z.string().min(1),
    'openid.identity': z.string().min(1),
    'openid.ns': z.string().min(1),
    'openid.sig': z.string().min(1),
    'openid.signed': z.string().min(1),
  })
  .catchall(z.string())

const steamProfile = z
  .object({
    response: z
      .object({
        players: z
          .array(
            z.object({ avatarfull: z.string().optional(), personaname: z.string().optional() }),
          )
          .nullish(),
      })
      .nullish(),
  })
  .nullish()

const verifyOpenId = async function verifyOpenId(params: z.infer<typeof openIdParams>) {
  // Validate the response by sending a verification request to Steam
  const verifyParams = new URLSearchParams({
    'openid.assoc_handle': params['openid.assoc_handle'] ?? '',
    'openid.mode': 'check_authentication',
    'openid.ns': params['openid.ns'],
    'openid.sig': params['openid.sig'],
    'openid.signed': params['openid.signed'],
  })

  // Add all signed parameters to the verification request
  const signedParams = params['openid.signed'].split(',')
  for (const param of signedParams) {
    const fullParam = `openid.${param}`
    if (params[fullParam] !== undefined) {
      verifyParams.append(fullParam, params[fullParam])
    }
  }

  // Send verification request to Steam
  const verifyResponse = await fetch(STEAM_OPENID_URL, {
    body: verifyParams.toString(),
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    method: 'POST',
  })

  // An empty body fails verification.
  return verifyResponse.ok ? await verifyResponse.text() : ''
}

const handler = async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)

  if (!session?.user || !session.user.id) {
    res.status(401).json({ message: 'Unauthorized' })
    return
  }

  if (req.method === 'POST') {
    try {
      const parsed = openIdParams.safeParse(req.body)
      if (!parsed.success) {
        res.status(400).json({ message: 'Invalid OpenID parameters' })
        return
      }

      const params = parsed.data
      const steamId64 = params['openid.claimed_id'].split('/').pop()
      if (steamId64 === undefined || steamId64 === '') {
        res.status(400).json({ message: 'Could not extract Steam ID' })
        return
      }

      const verifyText = await verifyOpenId(params)
      // Check if verification is successful
      if (!verifyText.includes('is_valid:true')) {
        console.error('OpenID verification failed:', verifyText)
        res.status(400).json({ message: 'OpenID verification failed' })
        return
      }

      // Convert Steam64 to Steam32 ID
      const steam32Id = (BigInt(steamId64) - 76_561_197_960_265_728n).toString()

      // Fetch Steam profile data
      const profileResponse = await fetch(
        `http://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${
          process.env.STEAM_WEB_API
        }&steamids=${steamId64}`,
      )

      if (!profileResponse.ok) {
        throw new Error('Failed to fetch Steam profile data')
      }

      const profileJson = steamProfile.parse(await profileResponse.json())
      const player = profileJson?.response?.players?.at(0)
      const profileData = player
        ? { avatar: player.avatarfull, id: steam32Id, name: player.personaname }
        : null

      // Save the Steam ID to the user's account
      try {
        const steam32IdInt = Math.trunc(Number(steam32Id))

        await prisma.$transaction(async (tx) => {
          const existingSteamAccount = await tx.steamAccount.findUnique({
            where: {
              steam32Id: steam32IdInt,
            },
          })

          if (existingSteamAccount) {
            if (
              existingSteamAccount.userId !== session.user.id &&
              !existingSteamAccount.connectedUserIds.includes(session.user.id)
            ) {
              await tx.steamAccount.update({
                data: {
                  connectedUserIds: {
                    push: session.user.id,
                  },
                  updatedAt: new Date(),
                },
                where: {
                  steam32Id: steam32IdInt,
                },
              })
            }
          } else {
            await tx.steamAccount.create({
              data: {
                name: profileData?.name ?? null,
                steam32Id: steam32IdInt,
                userId: session.user.id,
              },
            })
          }

          // If user doesn't have a primary account yet, set this one as primary
          const user = await tx.user.findUnique({
            select: {
              steam32Id: true,
            },
            where: {
              id: session.user.id,
            },
          })

          if ((user?.steam32Id ?? 0) === 0) {
            await tx.user.update({
              data: {
                steam32Id: steam32IdInt,
                updatedAt: new Date(),
              },
              where: {
                id: session.user.id,
              },
            })
          }
        })
      } catch (saveError) {
        captureException(saveError)
        console.error('Error saving Steam ID:', saveError)
        // Continue processing - we'll still return the verified Steam ID even if saving fails
      }

      res.status(200).json({
        message: 'Steam authentication validated successfully',
        profileData,
        steam32Id,
      })
      return
    } catch (error) {
      captureException(error)
      console.error('Error validating Steam authentication:', error)
      res.status(500).json({ message: 'Internal server error' })
      return
    }
  }

  res.status(405).json({ message: 'Method not allowed' })
}

export default withMethods(['POST'], handler)
