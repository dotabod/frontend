import type { NextRequest } from 'next/server'

import { getServerSession } from '@/lib/api/get-server-session'
import prisma from '@/lib/db'
import { SETUP_SIGNAL_KEYS } from '@/lib/setup-signal-keys'

const diagnosticKeys = [
  SETUP_SIGNAL_KEYS.gsiLastSeen,
  SETUP_SIGNAL_KEYS.overlayPageLastSeen,
  SETUP_SIGNAL_KEYS.overlaySocketLastSeen,
]

export const GET = async (request: NextRequest): Promise<Response> => {
  const session = await getServerSession(request)
  if (!session?.user || !session.user.id) {
    return Response.json({ message: 'Unauthorized' }, { status: 403 })
  }

  const rows = await prisma.setting.findMany({
    select: { key: true, updatedAt: true },
    where: { key: { in: diagnosticKeys }, userId: session.user.id },
  })
  const timestamps = new Map(rows.map((row) => [row.key, row.updatedAt.toISOString()]))

  return Response.json({
    gsiLastSeenAt: timestamps.get(SETUP_SIGNAL_KEYS.gsiLastSeen) ?? null,
    overlayPageLastSeenAt: timestamps.get(SETUP_SIGNAL_KEYS.overlayPageLastSeen) ?? null,
    overlaySocketLastSeenAt: timestamps.get(SETUP_SIGNAL_KEYS.overlaySocketLastSeen) ?? null,
  })
}
