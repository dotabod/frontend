import type { CosmeticLoadout, Prisma } from '@prisma/client'
import { z } from 'zod/v4'

import { bestRarity, rarityMeta, STEAM_CDN } from './cosmetics'
import type { CosmeticItem } from './cosmetics'

type Loadout = Pick<CosmeticLoadout, 'heroId' | 'heroName' | 'items' | 'updatedAt'>

const itemSchema = z.object({
  defindex: z.number(),
  icon: z.string().nullish(),
  marketHashName: z.string().nullish(),
  marketable: z.boolean().nullish(),
  name: z.string(),
  rarity: z.string().nullish(),
  slot: z.string().nullish(),
})

// Older captures can be incomplete. Keep valid items even if another slot is corrupt.
export const readCosmetics = (items: Prisma.JsonValue): CosmeticItem[] => {
  const equipped: CosmeticItem[] = []
  if (Array.isArray(items)) {
    for (const item of items) {
      const result = itemSchema.safeParse(item)
      if (result.success) {
        equipped.push({
          ...result.data,
          marketable: result.data.marketable ?? false,
          slot: result.data.slot ?? '',
        })
      }
    }
  }
  return equipped
}

// Read just the rarity for grid and sibling ordering. Only the detail page needs
// fully parsed items, and only for the selected hero.
export const summarizeLoadout = (loadout: Loadout, counts?: Map<string, number>) => {
  const items = Array.isArray(loadout.items) ? loadout.items : []
  const rarity = bestRarity(items, counts)
  return {
    bestRarity: rarity ?? null,
    itemCount: items.length,
    loadout,
    rank: rarityMeta(rarity)?.rank ?? -1,
  }
}

export const orderLoadouts = (loadouts: Loadout[], counts?: Map<string, number>) =>
  loadouts
    .map((loadout) => summarizeLoadout(loadout, counts))
    .toSorted(
      (a, b) => b.rank - a.rank || b.loadout.updatedAt.getTime() - a.loadout.updatedAt.getTime(),
    )

export const heroArtwork = (
  heroes: Record<number, { img?: string }>,
  heroId: number,
  crop = false,
) => {
  const img = heroes[heroId]?.img
  if (img === undefined || img === '') {
    return null
  }
  const path = crop ? img.replace('/heroes/', '/heroes/crops/').replace(/\?$/u, '') : img
  return STEAM_CDN + path
}
