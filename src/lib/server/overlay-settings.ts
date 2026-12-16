import type { Account, Setting, SteamAccount, Subscription, User } from '@prisma/client'

import prisma from '@/lib/db'
import { Settings } from '@/lib/default-settings'
import { retryReadOnDroppedConnection } from '@/lib/dropped-connection-retry'

interface OverlaySettings
  extends Pick<User, 'beta_tester' | 'locale' | 'stream_online'>, Pick<User, 'mmr' | 'steam32Id'> {
  Account: Pick<Account, 'providerAccountId'> | null
  SteamAccount: Pick<SteamAccount, 'leaderboard_rank' | 'mmr' | 'steam32Id'>[]
  settings: Pick<Setting, 'key' | 'value'>[]
  subscription: Pick<Subscription, 'status' | 'stripeSubscriptionId' | 'tier' | 'transactionType'>[]
}

// Each reconnect needs a fresh snapshot. Fetch the four relations in one round trip
// without multiplying the rows of one collection by the size of another. Keep the
// subscription order and eligibility in sync with the dashboard settings query.
export const readOverlaySettings = async (id: string): Promise<OverlaySettings | undefined> => {
  const [row] = await retryReadOnDroppedConnection(
    'readOverlaySettings',
    async () =>
      await prisma.$queryRaw<OverlaySettings[]>`
      SELECT u.beta_tester, u.locale, u.mmr, u."steam32Id", u.stream_online,
        (SELECT json_build_object('providerAccountId', a."providerAccountId")
          FROM accounts a WHERE a."userId" = u.id) AS "Account",
        COALESCE((SELECT json_agg(json_build_object(
          'leaderboard_rank', sa.leaderboard_rank, 'mmr', sa.mmr, 'steam32Id', sa."steam32Id"))
          FROM steam_accounts sa WHERE sa."userId" = u.id), '[]') AS "SteamAccount",
        COALESCE((SELECT json_agg(json_build_object('key', s.key, 'value', s.value))
          FROM settings s WHERE s."userId" = u.id AND s.key <> ${Settings.obsServerPassword}), '[]') AS settings,
        COALESCE((SELECT json_agg(json_build_object(
          'status', sub.status, 'tier', sub.tier, 'transactionType', sub."transactionType",
          'stripeSubscriptionId', sub."stripeSubscriptionId")
          ORDER BY sub.status, sub."transactionType" DESC, sub.created_at DESC)
          FROM subscriptions sub WHERE sub."userId" = u.id AND (
            (NOT sub."isGift" AND sub.status IN ('ACTIVE', 'TRIALING', 'PAST_DUE'))
            OR (sub.status = 'ACTIVE' AND sub."transactionType" = 'LIFETIME')
          )), '[]') AS subscription
      FROM users u WHERE u.id = ${id}
    `,
  )
  return row
}
