import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { getServerSession } from '@/lib/api/get-server-session'
import { readBody } from '@/lib/api/request'
import prisma from '@/lib/db'
import { localePatchSchema } from '@/lib/validations/setting'

export const GET = withAuthentication(async (request) => {
  const session = await getServerSession(request)

  if (!session?.user || !session.user.id) {
    return new Response(null, { status: 500 })
  }

  const locale = await prisma.user.findFirst({
    select: {
      locale: true,
    },
    where: {
      id: session.user.id,
    },
  })

  return Response.json(locale)
})

export const PATCH = withAuthentication(async (request) => {
  const session = await getServerSession(request)

  if (!session?.user || !session.user.id) {
    return new Response(null, { status: 500 })
  }

  const payload = await readBody(request)
  if (payload.error) {
    return payload.error
  }
  const body = localePatchSchema.parse(JSON.parse(String(payload.body)))

  await prisma.user.update({
    data: {
      locale: body,
      updatedAt: new Date(),
    },
    where: {
      id: session.user.id,
    },
  })

  return Response.json({ status: 'ok' })
})
