import { setUser } from '@sentry/nextjs'

import { getServerSession } from '@/lib/api/get-server-session'
import { readQuery } from '@/lib/api/request'
import type { RouteHandler, RouteParams } from '@/lib/api/request'

const hasIdentifier = (value: string | string[] | undefined) =>
  !Array.isArray(value) && value !== undefined && value !== ''

export const withAuthentication = function withAuthentication<Params extends RouteParams>(
  handler: RouteHandler<Params>,
): RouteHandler<Params> {
  return async (request, context) => {
    const session = await getServerSession(request)
    const query = readQuery(request, await context.params)
    const user = session?.user
    const userId = query.id ?? user?.id ?? query.token
    const { username } = query

    if (Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN) && user && user.id) {
      setUser({
        email: user.email ?? undefined,
        id: user.id,
        isImpersonating: user.isImpersonating,
        locale: user.locale,
        twitchId: user.twitchId,
        username: user.name,
      })
    }

    if (!hasIdentifier(userId) && !hasIdentifier(username)) {
      return Response.json({ message: 'Unauthorized' }, { status: 403 })
    }

    return await handler(request, context)
  }
}
