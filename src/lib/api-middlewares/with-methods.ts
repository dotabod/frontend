import type { NextApiHandler, NextApiRequest, NextApiResponse } from 'next'

export const withMethods = function withMethods(methods: string[], handler: NextApiHandler) {
  return async (req: NextApiRequest, res: NextApiResponse) => {
    if (req.method === undefined || req.method === '' || !methods.includes(req.method)) {
      res.status(405).end()
      return
    }

    // Next API routes write to res and must resolve without a return value.
    await handler(req, res)
  }
}
