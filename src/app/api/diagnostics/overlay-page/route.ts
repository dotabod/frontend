import { Prisma } from '@prisma/client'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { readBody } from '@/lib/api/request'
import prisma from '@/lib/db'
import { SETUP_SIGNAL_KEYS } from '@/lib/setup-signal-keys'

const bodySchema = z.object({ userId: z.guid() })

export const POST = async (request: NextRequest): Promise<Response> => {
  const payload = await readBody(request)
  if (payload.error) {
    return payload.error
  }
  const parsed = bodySchema.safeParse(payload.body)
  if (!parsed.success) {
    return Response.json({ message: 'Invalid user ID' }, { status: 422 })
  }

  const { userId } = parsed.data
  try {
    await prisma.setting.upsert({
      create: { key: SETUP_SIGNAL_KEYS.overlayPageLastSeen, userId, value: true },
      update: { updatedAt: new Date(), value: true },
      where: { key_userId: { key: SETUP_SIGNAL_KEYS.overlayPageLastSeen, userId } },
    })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
      return Response.json({ message: 'User not found' }, { status: 404 })
    }
    throw error
  }
  return new Response(null, { status: 204 })
}
