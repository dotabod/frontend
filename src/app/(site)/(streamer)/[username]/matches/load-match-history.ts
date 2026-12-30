import type { Prisma } from '@prisma/client'
import { notFound } from 'next/navigation'
import { cache } from 'react'

import prisma from '@/lib/db'
import {
  buildHeroPerformance,
  buildMatchHistorySummary,
  buildMatchRows,
  decodeMatchHistoryCursor,
  encodeMatchHistoryCursor,
  loadMatchResults,
  matchDate,
} from '@/lib/match-history'
import { sharePage } from '@/lib/server/page-policy'

import type { MatchHistoryPageProps, MatchPeriod, MatchView } from './match-history-page'

const PAGE_SIZE = 20

export interface MatchHistoryQuery {
  cursor?: string | string[]
  period?: string | string[]
  view?: string | string[]
}

const periodStart = function periodStart(period: MatchPeriod): Date | null {
  if (period === 'all') {
    return null
  }
  const days = period === '7d' ? 7 : 30
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000)
}

const normalizePeriod = function normalizePeriod(
  value: string | string[] | undefined,
): MatchPeriod {
  return value === '7d' || value === '30d' ? value : 'all'
}

const normalizeView = function normalizeView(value: string | string[] | undefined): MatchView {
  return value === 'heroes' ? 'heroes' : 'matches'
}

const shareHistory = () => {
  sharePage('public, s-maxage=300, stale-while-revalidate=3600')
}

// cache() compares arguments by identity, so this takes strings instead of the query object.
const loadPage = cache(
  async (
    login: string,
    period: MatchPeriod,
    view: MatchView,
    rawCursor: string | undefined,
  ): Promise<MatchHistoryPageProps> => {
    if (login === '') {
      shareHistory()
      notFound()
    }
    const username = login.toLowerCase()
    const cursor = decodeMatchHistoryCursor(rawCursor)
    const start = periodStart(period)

    const user = await prisma.user.findFirst({
      select: { displayName: true, id: true, image: true, name: true },
      where: { bannedAt: null, name: username },
    })
    if (!user) {
      shareHistory()
      notFound()
    }

    const periodWhere: Prisma.matchesWhereInput = {
      userId: user.id,
      won: { not: null },
    }
    if (start !== null) {
      periodWhere.created_at = { gte: start }
    }

    const cursorWhere = cursor
      ? {
          OR: [
            { created_at: { lt: new Date(cursor.createdAt) } },
            { created_at: new Date(cursor.createdAt), id: { lt: cursor.id } },
          ],
        }
      : {}

    const [groups, matchRows, oldestTracked, heroesModule] = await Promise.all([
      loadMatchResults(prisma.matches, periodWhere),
      view === 'matches'
        ? prisma.matches.findMany({
            orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
            select: {
              created_at: true,
              dire_score: true,
              game_mode: true,
              hero_name: true,
              id: true,
              is_doubledown: true,
              is_party: true,
              kda: true,
              lobby_type: true,
              matchId: true,
              myTeam: true,
              radiant_score: true,
              won: true,
            },
            take: PAGE_SIZE + 1,
            where: { ...periodWhere, ...cursorWhere },
          })
        : Promise.resolve([]),
      prisma.matches.findFirst({
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        select: { created_at: true },
        where: { userId: user.id, won: { not: null } },
      }),
      import('dotaconstants/build/heroes.json'),
    ])

    const summary = buildMatchHistorySummary(groups)
    const heroPerformance = buildHeroPerformance(groups, heroesModule.default)

    const hasNextPage = matchRows.length > PAGE_SIZE
    const pageRows = hasNextPage ? matchRows.slice(0, PAGE_SIZE) : matchRows
    const nextRow = hasNextPage ? pageRows.at(-1) : null

    shareHistory()
    return {
      displayName: user.displayName ?? user.name,
      heroPerformance,
      image: user.image,
      matches: buildMatchRows(pageRows, heroPerformance),
      nextCursor: nextRow
        ? encodeMatchHistoryCursor({
            createdAt: nextRow.created_at.toISOString(),
            id: nextRow.id,
          })
        : null,
      oldestTrackedLabel: oldestTracked ? matchDate.format(oldestTracked.created_at) : null,
      period,
      summary,
      username: user.name,
      view,
    }
  },
)

export const loadMatchHistory = async (
  login: string,
  { cursor, period, view }: MatchHistoryQuery,
) =>
  await loadPage(
    login,
    normalizePeriod(period),
    normalizeView(view),
    Array.isArray(cursor) ? undefined : cursor,
  )
