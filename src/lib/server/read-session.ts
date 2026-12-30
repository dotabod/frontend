import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import type { Session } from 'next-auth'

import { authOptions } from '@/lib/auth'

interface SessionSource {
  cookies: { getAll: () => { name: string; value: string }[] }
  headers: Headers
}

/**
 * next-auth's own session, whose managed-channel ID is still encrypted. Reading it doesn't renew
 * the cookie. Only the browser's requests to /api/auth/session do that: one when the app loads, then
 * useSessionRenewal's while the tab stays open.
 */
export const readSession = async ({ cookies, headers }: SessionSource): Promise<Session | null> => {
  const request = {
    cookies: Object.fromEntries(cookies.getAll().map(({ name, value }) => [name, value])),
    headers: Object.fromEntries(headers),
  }
  const response = { getHeader: () => null, setHeader: () => response }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, anti-slop/no-chained-type-assertions -- SAFETY: next-auth reads only cookies and headers, and writes only Set-Cookie.
  const args = [request, response] as unknown as [NextApiRequest, NextApiResponse]
  return await getServerSession(...args, authOptions)
}
