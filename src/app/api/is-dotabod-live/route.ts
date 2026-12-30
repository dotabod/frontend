import { captureException } from '@sentry/nextjs'

import prisma from '@/lib/db'

export const GET = async (): Promise<Response> => {
  try {
    const data = await prisma.user.findFirst({
      select: {
        stream_online: true,
      },
      where: {
        name: 'dotabod',
      },
    })
    return Response.json(data?.stream_online ?? false)
  } catch (error) {
    captureException(error)
    return new Response(null, { status: 500 })
  }
}
