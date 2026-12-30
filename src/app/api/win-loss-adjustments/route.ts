import { captureException } from '@sentry/nextjs'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { getServerSession } from '@/lib/api/get-server-session'
import { readBody } from '@/lib/api/request'
import prisma from '@/lib/db'

const adjustmentSchema = z.object({
  delta: z
    .number()
    .int()
    .min(-1000)
    .max(1000)
    .refine((value) => value !== 0),
  lobbyType: z.union([z.literal(0), z.literal(7)]),
  won: z.boolean(),
})

export const POST = async (request: NextRequest): Promise<Response> => {
  const session = await getServerSession(request)
  if (!session?.user || !session.user.id) {
    return Response.json({ message: 'Unauthorized' }, { status: 403 })
  }

  try {
    const payload = await readBody(request)
    if (payload.error) {
      return payload.error
    }
    const text = z.string().safeParse(payload.body)
    const body: unknown = text.success ? JSON.parse(text.data) : payload.body
    const adjustment = adjustmentSchema.parse(body)
    const created = await prisma.winLossAdjustment.create({
      data: {
        ...adjustment,
        userId: session.user.id,
      },
      select: { createdAt: true },
    })

    return Response.json(created, { status: 201 })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return Response.json(error.issues, { status: 422 })
    }

    captureException(error)
    console.error('Error creating win/loss adjustment:', error)
    return new Response(null, { status: 500 })
  }
}
