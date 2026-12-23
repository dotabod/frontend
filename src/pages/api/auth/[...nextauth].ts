import { captureMessage } from '@sentry/nextjs'
import type { NextApiRequest, NextApiResponse } from 'next'
import NextAuth from 'next-auth'

import { authOptions } from '@/lib/auth'
import { resolveOAuthCallbackShortCircuit } from '@/lib/oauth-callback-guard'

export default async function handler(req: NextApiRequest, res: NextApiResponse): Promise<void> {
  const shortCircuit = resolveOAuthCallbackShortCircuit(req)
  if (shortCircuit === null) {
    await NextAuth(req, res, authOptions)
    return
  }

  // A cancelled consent screen, an empty callback, or a repeated callback from someone already
  // signed in needs no follow-up. A signed-out visitor without the state cookie stays visible at
  // info level, so a change that stops the cookie being set would still show up as a jump in these.
  if (shortCircuit.reason === 'state_missing' && !shortCircuit.hasSession) {
    captureMessage('OAuth callback without state cookie', {
      fingerprint: ['oauth-callback', 'state-missing'],
      level: 'info',
      tags: { source: 'next-auth' },
    })
  }
  res.redirect(302, shortCircuit.location)
}
