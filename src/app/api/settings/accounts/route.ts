import type { Prisma, SteamAccount } from '@prisma/client'
import { captureException } from '@sentry/nextjs'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { getServerSession } from '@/lib/api/get-server-session'
import { readBody } from '@/lib/api/request'
import prisma from '@/lib/db'

const accountUpdateSchema = z
  .array(
    z.object({
      delete: z.boolean().optional(),
      mmr: z.number().min(0).max(30_000),
      name: z.string().max(500).optional(),
      steam32Id: z.number().min(0),
    }),
  )
  .max(500)

const getAccounts = async function getAccounts(userId: string) {
  try {
    const accounts = await prisma.steamAccount.findMany({
      select: {
        connectedUserIds: true,
        leaderboard_rank: true,
        mmr: true,
        name: true,
        steam32Id: true,
        user: {
          select: {
            id: true,
            name: true,
          },
        },
      },
      where: {
        OR: [
          { userId },
          {
            connectedUserIds: {
              has: userId,
            },
          },
        ],
      },
    })

    return accounts.map((account) => {
      const { user, connectedUserIds, ...accountData } = account

      if (user?.id === userId) {
        return { ...accountData, canEdit: true }
      }

      const filteredConnections = connectedUserIds?.filter((id) => id === userId)
      if (filteredConnections?.length) {
        return {
          ...accountData,
          canEdit: false,
          connectedUserIds: user?.name ? [user.name] : [],
        }
      }

      return { ...accountData, canEdit: false }
    })
  } catch (error) {
    captureException(error)
    console.error('Error in getAccounts:', error)
    return null
  }
}

const handleGetRequest = async function handleGetRequest(_request: NextRequest, userId: string) {
  const accounts = await getAccounts(userId)
  if (!accounts) {
    return new Response(null, { status: 500 })
  }
  return Response.json({ accounts })
}

const handlePatchRequest = async function handlePatchRequest(request: NextRequest, userId: string) {
  try {
    const payload = await readBody(request)
    if (payload.error) {
      return payload.error
    }
    const accountUpdates = accountUpdateSchema.parse(JSON.parse(String(payload.body)))
    const requestedAccountIds = [...new Set(accountUpdates.map(({ steam32Id }) => steam32Id))]
    const ownedAccounts = requestedAccountIds.length
      ? await prisma.steamAccount.findMany({
          select: { steam32Id: true },
          where: {
            steam32Id: { in: requestedAccountIds },
            userId,
          },
        })
      : []

    const ownedAccountIds = new Set(ownedAccounts.map(({ steam32Id }) => steam32Id))
    if (requestedAccountIds.some((steam32Id) => !ownedAccountIds.has(steam32Id))) {
      return new Response(null, { status: 403 })
    }

    const updatePromises: Prisma.PrismaPromise<Pick<SteamAccount, 'mmr' | 'name' | 'steam32Id'>>[] =
      []
    for (const update of accountUpdates) {
      const where = { steam32Id: update.steam32Id }
      updatePromises.push(
        update.delete === true
          ? prisma.steamAccount.delete({ where })
          : prisma.steamAccount.update({
              data: { mmr: update.mmr, steam32Id: update.steam32Id, updatedAt: new Date() },
              select: { mmr: true, name: true, steam32Id: true },
              where,
            }),
      )
    }

    const updatedAccounts = await prisma.$transaction(updatePromises)
    return Response.json({ accounts: updatedAccounts })
  } catch (error) {
    captureException(error)
    if (error instanceof z.ZodError) {
      return Response.json(error.issues, { status: 422 })
    }
    console.error('Error in handlePatchRequest:', error)
    return new Response(null, { status: 500 })
  }
}

const withUser =
  (handle: (request: NextRequest, userId: string) => Promise<Response>) =>
  async (request: NextRequest): Promise<Response> => {
    const session = await getServerSession(request)
    const userId = session?.user?.id

    if (userId === undefined || userId === '') {
      return Response.json({ message: 'Unauthorized' }, { status: 401 })
    }

    return await handle(request, userId)
  }

export const GET = withUser(handleGetRequest)
export const PATCH = withUser(handlePatchRequest)
