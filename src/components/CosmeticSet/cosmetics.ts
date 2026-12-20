// Shared cosmetic-set primitives: types, the Steam rarity palette, and the pure
// helpers used by the loadout detail page, the collection grid, and the hero cards.

import type { Prisma } from '@prisma/client'

export const STEAM_CDN = 'https://cdn.cloudflare.steamstatic.com'

export interface CosmeticItem {
  defindex: number
  name: string
  slot: string
  rarity?: string | null
  marketHashName?: string | null
  marketable: boolean
  icon?: string | null
}

// In-game loadout order; used only as a tiebreak once items are ranked by rarity.
const SLOT_ORDER = [
  'weapon',
  'head',
  'shoulder',
  'arms',
  'back',
  'belt',
  'legs',
  'neck',
  'tail',
  'misc',
  'mount',
  'summon',
  'taunt',
  'ability',
  'voice',
]

// Canonical Steam / Dota item-quality colors, in ascending prestige. These are the
// exact hues players already see in their inventory, so they read as meaningful data,
// not decoration. Kept as hex on purpose: fidelity to the external system matters more
// than re-deriving them in OKLCH.
interface Rarity {
  rank: number
  color: string
  label: string
}

interface RarityPalette {
  [rarity: string]: Rarity | undefined
}

export const RARITY_META: RarityPalette = {
  ancient: { color: '#eb4b4b', label: 'Ancient', rank: 7 },
  arcana: { color: '#ade55c', label: 'Arcana', rank: 6 },
  common: { color: '#b0c3d9', label: 'Common', rank: 0 },
  immortal: { color: '#e4ae39', label: 'Immortal', rank: 5 },
  legendary: { color: '#d32ce6', label: 'Legendary', rank: 4 },
  mythical: { color: '#8847ff', label: 'Mythical', rank: 3 },
  rare: { color: '#4b69ff', label: 'Rare', rank: 2 },
  uncommon: { color: '#5e98d9', label: 'Uncommon', rank: 1 },
}

// Slots arrive as raw tokens like "body_head"; show them as "Body Head".
export const formatSlot = (slot: string) =>
  slot.replaceAll('_', ' ').replaceAll(/\b\w/gu, (c) => c.toUpperCase())

// Fallback monogram for items that have no captured icon (most do not).
export const initials = (name: string) =>
  name
    .split(/\s+/u)
    .slice(0, 2)
    .map((w) => w[0] ?? '')
    .join('')
    .toUpperCase()

export const hexA = (hex: string, alpha: number) =>
  hex +
  Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0')

export const rarityMeta = (rarity: string | null | undefined) =>
  rarity !== null && rarity !== undefined && Object.hasOwn(RARITY_META, rarity)
    ? RARITY_META[rarity]
    : undefined

export const rarityOf = (item: CosmeticItem) => rarityMeta(item.rarity)
export const rarityRank = (item: CosmeticItem) => rarityOf(item)?.rank ?? -1

export const marketUrl = function marketUrl(item: CosmeticItem): string | null {
  if (
    !item.marketable ||
    item.marketHashName === null ||
    item.marketHashName === undefined ||
    item.marketHashName === ''
  ) {
    return null
  }
  return `https://steamcommunity.com/market/listings/570/${encodeURIComponent(item.marketHashName)}`
}

export const sortByRarity = function sortByRarity(items: CosmeticItem[]): CosmeticItem[] {
  return items.toSorted((a, b) => {
    const byRarity = rarityRank(b) - rarityRank(a)
    if (byRarity) {
      return byRarity
    }
    const ai = SLOT_ORDER.indexOf(a.slot)
    const bi = SLOT_ORDER.indexOf(b.slot)
    const bySlot = (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi)
    if (bySlot) {
      return bySlot
    }
    return a.name.localeCompare(b.name)
  })
}

const hasRarity = (item: Prisma.JsonValue | CosmeticItem): item is { rarity: string } =>
  item !== null &&
  typeof item === 'object' &&
  !Array.isArray(item) &&
  typeof item.rarity === 'string'

// Track the strongest rarity and the optional collection trophy tally in one pass.
export const bestRarity = (
  items: (Prisma.JsonValue | CosmeticItem)[],
  counts?: Map<string, number>,
) => {
  let rank = -1
  let best: string | undefined
  for (const item of items) {
    if (!hasRarity(item)) {
      continue
    }
    const { rarity } = item
    const itemRank = rarityMeta(rarity)?.rank ?? -1
    if (itemRank > rank) {
      best = rarity
      rank = itemRank
    }
    if (counts && itemRank >= 4) {
      counts.set(rarity, (counts.get(rarity) ?? 0) + 1)
    }
  }
  return best
}

// A collection highlights legendary and better items. A hero also shows mythical.
export const rarityTally = (counts: Map<string, number>, minimumRank: number, limit: number) => {
  const tally: { count: number; rarity: string }[] = []
  for (const [rarity, count] of counts) {
    if ((rarityMeta(rarity)?.rank ?? -1) >= minimumRank) {
      tally.push({ count, rarity })
    }
  }
  return tally
    .toSorted((a, b) => (rarityMeta(b.rarity)?.rank ?? -1) - (rarityMeta(a.rarity)?.rank ?? -1))
    .slice(0, limit)
}
