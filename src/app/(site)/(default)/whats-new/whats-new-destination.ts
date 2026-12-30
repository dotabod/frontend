import { getToken } from 'next-auth/jwt'
import type { NextRequest } from 'next/server'

/**
 * Where a visitor to /whats-new goes instead, or null to show the public page. This only chooses
 * the destination. The dashboard enforces its own access checks.
 */
export const whatsNewDestination = async (req: NextRequest) =>
  (await getToken({ req })) ? '/dashboard/whats-new' : null
