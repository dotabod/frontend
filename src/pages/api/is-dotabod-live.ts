import { captureException } from '@sentry/nextjs'
import type { NextApiRequest, NextApiResponse } from 'next'

import { withMethods } from '@/lib/api-middlewares/with-methods'
import prisma from '@/lib/db'

const handler = async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.status(500).end()
    return
  }

  try {
    const data = await prisma.user.findFirst({
      select: {
        stream_online: true,
      },
      where: {
        name: 'dotabod',
      },
    })
    res.json(data?.stream_online ?? false)
  } catch (error) {
    captureException(error)
    res.status(500).end()
  }
}

export default withMethods(['GET'], handler)
