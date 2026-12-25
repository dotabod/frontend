import { captureException } from '@sentry/nextjs'
import { z } from 'zod'

import prisma from '@/lib/db'
import { providerReadSignal } from '@/lib/provider-read-signal'

const TWITCH_VALIDATE_URL = 'https://id.twitch.tv/oauth2/validate'
const TWITCH_TOKEN_URL = 'https://id.twitch.tv/oauth2/token'
const CLIENT_ID = process.env.TWITCH_CLIENT_ID
const CLIENT_SECRET = process.env.TWITCH_CLIENT_SECRET

if (
  CLIENT_ID === undefined ||
  CLIENT_ID === '' ||
  CLIENT_SECRET === undefined ||
  CLIENT_SECRET === ''
) {
  throw new Error('TWITCH_CLIENT_ID or TWITCH_CLIENT_SECRET is not set')
}

const refreshedTokens = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
})

const validateToken = async function validateToken(accessToken: string) {
  return await fetch(TWITCH_VALIDATE_URL, {
    headers: {
      Authorization: `OAuth ${accessToken}`,
    },
    method: 'GET',
    signal: providerReadSignal(),
  })
}

const refreshToken = async function refreshToken(token: string) {
  return await fetch(TWITCH_TOKEN_URL, {
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      grant_type: 'refresh_token',
      refresh_token: token,
    }),
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    method: 'POST',
  })
}

// On failure, `signInAgain` says whether a new Twitch sign-in would fix it. If not, trying later might.
export const getTwitchTokens = async function getTwitchTokens(userId: string) {
  try {
    const user = await prisma.user.findFirst({
      select: {
        Account: {
          select: {
            access_token: true,
            providerAccountId: true,
            refresh_token: true,
            scope: true,
          },
        },
      },
      where: {
        Account: {
          scope: {
            // Their latest token should have scopes required for calling the Twitch API
            contains: 'moderator:read:followers',
          },
        },
        id: userId,
      },
    })

    if (!user?.Account || user.Account.providerAccountId === '') {
      return {
        error: true,
        message: 'No provider account ID found',
        signInAgain: true,
      }
    }

    const validateResponse = await validateToken(user.Account.access_token)
    if (validateResponse.status === 200) {
      return {
        accessToken: user.Account.access_token,
        providerAccountId: user.Account.providerAccountId,
        scope: user.Account.scope,
      }
    }
    if (validateResponse.status === 401) {
      const refreshResponse = await refreshToken(user.Account.refresh_token)
      if (refreshResponse.status === 200) {
        const newTokens = refreshedTokens.parse(await refreshResponse.json())
        await prisma.user.update({
          data: {
            Account: {
              update: {
                access_token: newTokens.access_token,
                refresh_token: newTokens.refresh_token,
                updatedAt: new Date(),
              },
            },
          },
          where: { id: userId },
        })
        return {
          accessToken: newTokens.access_token,
          providerAccountId: user.Account.providerAccountId,
          scope: user.Account.scope,
        }
      }
      const error: unknown = await refreshResponse.json()
      return {
        error,
        message: 'Failed to refresh token',
        // Twitch no longer accepts the stored refresh token.
        signInAgain: [400, 401].includes(refreshResponse.status),
      }
    }
    const error: unknown = await validateResponse.json()
    return {
      error,
      message: 'Failed to validate token',
      signInAgain: false,
    }
  } catch (error) {
    captureException(error)
    return {
      error: error instanceof Error ? error.message : String(error),
      message: 'Failed to get info',
      signInAgain: false,
    }
  }
}
