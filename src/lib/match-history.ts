import type { matches as Match, Prisma, PrismaClient } from '@prisma/client'
import { z } from 'zod/v4'

const STEAM_CDN = 'https://cdn.cloudflare.steamstatic.com'

export interface MatchResultGroup {
  count: number
  heroName: string | null
  won: boolean | null
}

export interface HeroMetadata {
  icon?: string
  localized_name?: string
  name?: string
}

export interface HeroPerformance {
  heroImage: string | null
  heroKey: string
  heroName: string
  losses: number
  matches: number
  winRate: number
  wins: number
}

export interface MatchHistoryCursor {
  createdAt: string
  id: string
}

export interface Kda {
  assists: number
  deaths: number
  kills: number
}

export interface MatchHistoryRow {
  createdAt: string
  dateLabel: string
  heroImage: string | null
  heroName: string
  isDoubleDown: boolean
  kda: Kda | null
  matchId: string
  queueLabel: string
  score: string | null
  won: boolean
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu

const cursorSchema = z.object({
  createdAt: z.string().refine((value) => !Number.isNaN(Date.parse(value))),
  id: z.string().regex(UUID_PATTERN),
})

const kdaSchema = z.object({ assists: z.number(), deaths: z.number(), kills: z.number() })

export const matchDate = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
  year: 'numeric',
})

const percentage = function percentage(wins: number, matches: number): number {
  return matches > 0 ? Math.round((wins / matches) * 100) : 0
}

const fallbackHeroName = function fallbackHeroName(heroKey: string): string {
  return heroKey
    .replace(/^npc_dota_hero_/u, '')
    .split('_')
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(' ')
}

const heroMetadataByKey = function heroMetadataByKey(
  heroes: Record<string, HeroMetadata>,
): Map<string, HeroMetadata> {
  const byKey = new Map<string, HeroMetadata>()
  for (const hero of Object.values(heroes)) {
    if (hero.name !== undefined && hero.name !== '') {
      byKey.set(hero.name, hero)
    }
  }
  return byKey
}

export const loadMatchResults = async (
  matches: Pick<PrismaClient['matches'], 'groupBy'>,
  where: Prisma.matchesWhereInput,
): Promise<MatchResultGroup[]> => {
  const groups = await matches.groupBy({
    _count: { _all: true },
    by: ['hero_name', 'won'],
    where,
  })
  return groups.map((group) => ({
    count: group._count._all,
    heroName: group.hero_name,
    won: group.won,
  }))
}

export const buildMatchHistorySummary = function buildMatchHistorySummary(
  groups: MatchResultGroup[],
) {
  let wins = 0
  let losses = 0
  const heroes = new Set<string>()

  for (const group of groups) {
    if (group.won === true) {
      wins += group.count
    }
    if (group.won === false) {
      losses += group.count
    }
    if (group.heroName !== null && group.heroName !== '') {
      heroes.add(group.heroName)
    }
  }

  const matches = wins + losses
  return {
    heroesPlayed: heroes.size,
    losses,
    matches,
    winRate: percentage(wins, matches),
    wins,
  }
}

export const buildHeroPerformance = function buildHeroPerformance(
  groups: MatchResultGroup[],
  heroes: Record<string, HeroMetadata>,
): HeroPerformance[] {
  const metadata = heroMetadataByKey(heroes)
  const combined = new Map<string, { losses: number; wins: number }>()

  for (const group of groups) {
    if (group.heroName === null || group.heroName === '' || group.won === null) {
      continue
    }
    const current = combined.get(group.heroName) ?? { losses: 0, wins: 0 }
    if (group.won) {
      current.wins += group.count
    } else {
      current.losses += group.count
    }
    combined.set(group.heroName, current)
  }

  return [...combined.entries()]
    .map(([heroKey, result]) => {
      const hero = metadata.get(heroKey)
      const matches = result.wins + result.losses
      return {
        heroImage: hero?.icon !== undefined && hero.icon !== '' ? `${STEAM_CDN}${hero.icon}` : null,
        heroKey,
        heroName: hero?.localized_name ?? fallbackHeroName(heroKey),
        losses: result.losses,
        matches,
        winRate: percentage(result.wins, matches),
        wins: result.wins,
      }
    })
    .toSorted(
      (a, b) =>
        b.matches - a.matches || b.winRate - a.winRate || a.heroName.localeCompare(b.heroName),
    )
}

export const encodeMatchHistoryCursor = function encodeMatchHistoryCursor(
  cursor: MatchHistoryCursor,
): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url')
}

export const decodeMatchHistoryCursor = function decodeMatchHistoryCursor(
  value: string | string[] | undefined,
): MatchHistoryCursor | null {
  if (value === undefined || value === '' || Array.isArray(value)) {
    return null
  }

  try {
    const decoded: unknown = JSON.parse(Buffer.from(value, 'base64url').toString('utf-8'))
    return cursorSchema.safeParse(decoded).data ?? null
  } catch {
    return null
  }
}

export const readKda = (value: Prisma.JsonValue): Kda | null =>
  kdaSchema.safeParse(value).data ?? null

const queueName = (gameMode: number | null, lobbyType: number | null) => {
  if (gameMode === 23) {
    return 'Turbo'
  }
  if (lobbyType === 7) {
    return 'Ranked'
  }
  return lobbyType === 0 ? 'Unranked' : 'Queue not recorded'
}

export const formatQueueLabel = function formatQueueLabel({
  gameMode,
  isParty,
  lobbyType,
}: {
  gameMode: number | null
  isParty: boolean
  lobbyType: number | null
}): string {
  const queue = queueName(gameMode, lobbyType)
  return isParty ? `${queue} · Party` : queue
}

export const formatStreamerScore = function formatStreamerScore({
  direScore,
  myTeam,
  radiantScore,
}: {
  direScore: number | null
  myTeam: string
  radiantScore: number | null
}): string | null {
  if (radiantScore === null || direScore === null) {
    return null
  }
  return myTeam === 'dire' ? `${direScore}–${radiantScore}` : `${radiantScore}–${direScore}`
}

type RecordedMatch = Pick<
  Match,
  | 'created_at'
  | 'dire_score'
  | 'game_mode'
  | 'hero_name'
  | 'is_doubledown'
  | 'is_party'
  | 'kda'
  | 'lobby_type'
  | 'matchId'
  | 'myTeam'
  | 'radiant_score'
  | 'won'
>

export const buildMatchRows = (
  records: RecordedMatch[],
  heroes: HeroPerformance[],
): MatchHistoryRow[] => {
  if (records.length === 0) {
    return []
  }
  const byKey = new Map(heroes.map((hero) => [hero.heroKey, hero]))
  return records.map((match) => {
    const hero = match.hero_name === null ? undefined : byKey.get(match.hero_name)
    return {
      createdAt: match.created_at.toISOString(),
      dateLabel: matchDate.format(match.created_at),
      heroImage: hero?.heroImage ?? null,
      heroName: hero?.heroName ?? 'Unknown hero',
      isDoubleDown: match.is_doubledown,
      kda: readKda(match.kda),
      matchId: match.matchId,
      queueLabel: formatQueueLabel({
        gameMode: match.game_mode,
        isParty: match.is_party,
        lobbyType: match.lobby_type,
      }),
      score: formatStreamerScore({
        direScore: match.dire_score,
        myTeam: match.myTeam,
        radiantScore: match.radiant_score,
      }),
      won: match.won === true,
    }
  })
}
