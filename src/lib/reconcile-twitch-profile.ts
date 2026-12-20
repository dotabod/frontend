import type { PrismaClient } from '@prisma/client'

import { fetchHelixUser } from '@/lib/twitch-helix-profile'

// Reconciles users.name + users.displayName against /helix/users on every
// sign-in. Solves the edge case where a user changed their Twitch *login*
// (e.g. techleed → jamesleed) without changing their *display name* — the
// jwt() callback's rename-detection check compares `preferred_username`
// (which IS the display name), so it can't see login-only changes. Without
// this safety net the DB keeps the stale login and dotabod tries to join
// the wrong chat channel.
//
// Cost: one /helix/users call per fresh JWT (≈ every 3 days per active user
// at the current `session.maxAge`). Negligible.

interface ReconcileArgs {
  prisma: Pick<PrismaClient, 'user'>
  userId: string
  accessToken: string
  currentName: string | null
  currentDisplayName: string | null
}

export type ReconcileResult = 'updated' | 'no-change' | 'helix-unavailable'

export const reconcileTwitchProfile = async function reconcileTwitchProfile({
  prisma,
  userId,
  accessToken,
  currentName,
  currentDisplayName,
}: ReconcileArgs): Promise<ReconcileResult> {
  const helix = await fetchHelixUser(accessToken)
  if (!helix) {
    return 'helix-unavailable'
  }

  if (currentName === helix.login && currentDisplayName === helix.display_name) {
    return 'no-change'
  }

  await prisma.user.update({
    data: {
      displayName: helix.display_name,
      name: helix.login,
      updatedAt: new Date(),
    },
    where: { id: userId },
  })
  return 'updated'
}
