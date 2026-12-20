import { setUser } from '@sentry/nextjs'
import type { NextApiHandler, NextApiRequest, NextApiResponse } from 'next'

import { getServerSession } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'

const hasIdentifier = (value: string | string[] | undefined) =>
  !Array.isArray(value) && value !== undefined && value !== ''

export const withAuthentication = function withAuthentication(handler: NextApiHandler) {
  return async (req: NextApiRequest, res: NextApiResponse) => {
    const session = await getServerSession(req, res, authOptions)
    const user = session?.user
    const userId = req.query.id ?? user?.id ?? req.query.token
    const { username } = req.query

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
      res.status(403).json({ message: 'Unauthorized' })
      return
    }

    await handler(req, res)
  }
}
