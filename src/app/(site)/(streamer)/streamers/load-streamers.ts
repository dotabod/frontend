import type { Prisma } from '@prisma/client'

import type { StreamerSummary } from '@/components/Streamers/streamer-card'
import prisma from '@/lib/db'
import { tierForRank } from '@/lib/ranks'
import { sharePage } from '@/lib/server/page-policy'

import type { StreamersPageProps } from './streamers-page'

interface StreamAccount {
  steam32Id: number
  mmr: number
  leaderboard_rank: number | null
}

interface StreamerRow {
  name: string
  displayName: string | null
  image: string | null
  mmr: number
  followers: number | null
  steam32Id: number | null
  SteamAccount: StreamAccount[]
}

// Compact relative time ("just now", "3h ago", "2d ago") computed on the server against a
// single `now`, so offline cards read as recently-active without any client date use.
const formatRelativeAgo = (from: Date, now: number): string => {
  const sec = Math.max(0, Math.floor((now - from.getTime()) / 1000))
  if (sec < 60) {
    return 'just now'
  }
  const min = Math.floor(sec / 60)
  if (min < 60) {
    return `${min}m ago`
  }
  const hr = Math.floor(min / 60)
  if (hr < 24) {
    return `${hr}h ago`
  }
  const day = Math.floor(hr / 24)
  if (day < 7) {
    return `${day}d ago`
  }
  return `${Math.floor(day / 7)}w ago`
}

// Prefer the primary account's positive values. Fill any gaps independently
// with the highest MMR and the lowest positive standing across linked accounts.
const pickRank = (user: StreamerRow) => {
  let primary: StreamAccount | undefined
  let bestMmr = 0
  let bestStanding: number | null = null
  for (const account of user.SteamAccount) {
    if (account.steam32Id === user.steam32Id) {
      primary = account
    }
    bestMmr = Math.max(bestMmr, account.mmr)
    const rank = account.leaderboard_rank
    if (rank !== null && rank > 0 && (bestStanding === null || rank < bestStanding)) {
      bestStanding = rank
    }
  }
  const primaryMmr = primary?.mmr ?? 0
  const primaryStanding = primary?.leaderboard_rank ?? 0
  const fallbackMmr = bestMmr > 0 ? bestMmr : user.mmr
  return {
    mmr: primaryMmr > 0 ? primaryMmr : fallbackMmr,
    standing: primaryStanding > 0 ? primaryStanding : bestStanding,
  }
}

const toSummary = (
  user: StreamerRow,
  isLive: boolean,
  lastMatchLabel: string | null,
): StreamerSummary => {
  const { mmr, standing } = pickRank(user)
  return {
    displayName: user.displayName,
    followers: user.followers,
    image: user.image,
    isLive,
    lastMatchLabel,
    mmr,
    name: user.name,
    standing,
    tier: tierForRank(mmr, standing),
  }
}

const accountSelect = {
  leaderboard_rank: true,
  mmr: true,
  steam32Id: true,
} satisfies Prisma.SteamAccountSelect

const streamerSelect = {
  displayName: true,
  followers: true,
  image: true,
  mmr: true,
  name: true,
  steam32Id: true,
} satisfies Prisma.UserSelect

const loadRoster = async (now: number): Promise<StreamerSummary[]> => {
  // Anyone opted-in who has played recently, so the page is never empty for visitors
  // or crawlers even when nobody is live.
  const recentCutoff = new Date(now - 30 * 24 * 60 * 60 * 1000)
  const users = await prisma.user.findMany({
    orderBy: { followers: 'desc' },
    select: { ...streamerSelect, id: true },
    take: 300,
    where: {
      bannedAt: null,
      hideFromLeaderboard: false,
      matches: { some: { updated_at: { gte: recentCutoff } } },
      // Keep the offline roster disjoint from the live section.
      stream_online: false,
    },
  })

  if (users.length === 0) {
    return []
  }

  // Selecting the newest match through the relation makes Prisma load every match of every
  // user, so let Postgres group them. Reading the accounts alongside saves a round trip.
  const userId = { in: users.map((user) => user.id) }
  const [accounts, lastMatches] = await Promise.all([
    prisma.steamAccount.findMany({
      select: { ...accountSelect, userId: true },
      where: { userId },
    }),
    prisma.matches.groupBy({
      _max: { updated_at: true },
      by: ['userId'],
      where: { updated_at: { gte: recentCutoff }, userId },
    }),
  ])
  const accountsByUser = Map.groupBy(accounts, (account) => account.userId)
  const lastMatchByUser = new Map(lastMatches.map((row) => [row.userId, row._max.updated_at]))

  return users.map((user) => {
    const lastMatch = lastMatchByUser.get(user.id)
    return toSummary(
      { ...user, SteamAccount: accountsByUser.get(user.id) ?? [] },
      false,
      lastMatch ? formatRelativeAgo(lastMatch, now) : null,
    )
  })
}

export const loadStreamers = async (): Promise<StreamersPageProps> => {
  const now = Date.now()
  // Live: online AND a tracked match updated within the recency window, so we only badge
  // streamers actually playing right now (mirrors the homepage featured-users query).
  const liveMatchCutoff = new Date(now - 15 * 60 * 1000)

  const [liveUsers, roster] = await Promise.all([
    prisma.user.findMany({
      select: { ...streamerSelect, SteamAccount: { select: accountSelect } },
      where: {
        bannedAt: null,
        hideFromLeaderboard: false,
        matches: { some: { updated_at: { gte: liveMatchCutoff } } },
        stream_online: true,
      },
    }),
    loadRoster(now),
  ])

  sharePage('public, s-maxage=60, stale-while-revalidate=300')
  return {
    live: liveUsers.map((user) => toSummary(user, true, null)),
    roster,
  }
}
