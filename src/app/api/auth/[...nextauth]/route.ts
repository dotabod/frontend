import { captureMessage } from '@sentry/nextjs'
import NextAuth from 'next-auth'
import type { NextRequest } from 'next/server'

import { readBody, readQuery } from '@/lib/api/request'
import { authOptions } from '@/lib/auth'
import { resolveOAuthCallbackShortCircuit } from '@/lib/oauth-callback-guard'

const handler = async (
  request: NextRequest,
  context: { params: Promise<{ nextauth: string[] }> },
): Promise<Response> => {
  const shortCircuit = resolveOAuthCallbackShortCircuit({
    cookies: Object.fromEntries(request.cookies.getAll().map(({ name, value }) => [name, value])),
    method: request.method,
    query: readQuery(request, await context.params),
  })
  if (shortCircuit === null) {
    // NextAuth throws on JSON it can't parse, which answers 500. Check a copy of the body, so
    // NextAuth can still read the original.
    if (request.method === 'POST') {
      const { error } = await readBody(request.clone())
      if (error) {
        return error
      }
    }
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SAFETY: next-auth types its handler as any and returns a Response to route handlers.
    return (await NextAuth(request, context, authOptions)) as Response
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
  return new Response(null, { headers: { Location: shortCircuit.location }, status: 302 })
}

export { handler as GET, handler as POST }
