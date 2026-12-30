import type { CosmeticLoadout } from '@prisma/client'
import { notFound, redirect } from 'next/navigation'
import { cache } from 'react'

import { rarityTally } from '@/components/CosmeticSet/cosmetics'
import { heroArtwork, summarizeLoadout } from '@/components/CosmeticSet/loadouts'
import { normalizeProfileLogin } from '@/components/profile-sections'
import prisma from '@/lib/db'
import { buildHeroPerformance, buildMatchRows, loadMatchResults } from '@/lib/match-history'
import { getSubscription } from '@/lib/server/get-subscription'
import { sharePage } from '@/lib/server/page-policy'

import type { CollectionSummary, UserProfileProps } from './profile-page'

// With ~30k profile pages swept mostly by crawlers, share each one instead of rendering it again.
// Names without a profile are shared too.
const shareProfile = () => {
  sharePage('public, s-maxage=600, stale-while-revalidate=86400')
}

const isMaintenanceModeEnabled = function isMaintenanceModeEnabled() {
  return (
    process.env.IS_IN_MAINTENANCE_MODE === 'true' ||
    process.env.NEXT_PUBLIC_IS_IN_MAINTENANCE_MODE === 'true'
  )
}

const buildCollectionSummary = (
  loadouts: Pick<CosmeticLoadout, 'heroId' | 'heroName' | 'items' | 'updatedAt'>[],
  heroes: Record<number, { img?: string }>,
): CollectionSummary => {
  const counts = new Map<string, number>()
  const cards = loadouts
    .map((loadout) => summarizeLoadout(loadout, counts))
    .toSorted((a, b) => b.rank - a.rank)
    .slice(0, 5)
    .map(({ loadout, bestRarity }) => ({
      bestRarity,
      heroId: loadout.heroId,
      heroImg: heroArtwork(heroes, loadout.heroId),
      heroName: loadout.heroName,
    }))

  return { cards, count: loadouts.length, tally: rarityTally(counts, 4, 3) }
}

export const loadProfile = cache(async (rawUsername: string): Promise<UserProfileProps> => {
  if (rawUsername.toLowerCase() === '[username]') {
    redirect('/login')
  }

  if (isMaintenanceModeEnabled()) {
    redirect('/maintenance')
  }

  const username = normalizeProfileLogin(rawUsername)
  if (username === null) {
    shareProfile()
    notFound()
  }

  const userData = await prisma.user.findFirst({
    select: {
      Account: {
        select: {
          providerAccountId: true,
        },
      },
      cosmeticLoadouts: {
        select: { heroId: true, heroName: true, items: true, updatedAt: true },
      },
      createdAt: true,
      displayName: true,
      id: true,
      image: true,
      mmr: true,
      name: true,
      settings: {
        select: {
          key: true,
          value: true,
        },
        where: {
          key: {
            startsWith: 'command',
          },
        },
      },
      stream_online: true,
    },
    where: {
      bannedAt: null,
      name: username,
    },
  })

  if (!userData) {
    shareProfile()
    notFound()
  }

  const [subscription, groups, recentMatchRows, heroesModule] = await Promise.all([
    getSubscription(userData.id),
    loadMatchResults(prisma.matches, { userId: userData.id, won: { not: null } }),
    prisma.matches.findMany({
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      select: {
        created_at: true,
        dire_score: true,
        game_mode: true,
        hero_name: true,
        is_doubledown: true,
        is_party: true,
        kda: true,
        lobby_type: true,
        matchId: true,
        myTeam: true,
        radiant_score: true,
        won: true,
      },
      take: 5,
      where: { userId: userData.id, won: { not: null } },
    }),
    import('dotaconstants/build/heroes.json'),
  ])

  const collection = buildCollectionSummary(userData.cosmeticLoadouts, heroesModule.default)
  const heroPerformance = buildHeroPerformance(groups, heroesModule.default)
  const recentMatches = buildMatchRows(recentMatchRows, heroPerformance)

  const subscriptionInfo = {
    inGracePeriod: false,
    isGracePeriodPro: false,
    isLifetime: subscription?.transactionType === 'LIFETIME',
    isPro: subscription?.tier === 'PRO',
  }

  shareProfile()
  return {
    collection,
    heroPerformance,
    recentMatches,
    subscriptionInfo,
    userData: {
      createdAt: userData.createdAt.toISOString(),
      displayName: userData.displayName,
      image: userData.image,
      mmr: userData.mmr,
      name: userData.name,
      settings: userData.settings,
      stream_online: userData.stream_online,
      twitchId: userData.Account?.providerAccountId ?? null,
    },
    username,
  }
})
