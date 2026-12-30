import { notFound } from 'next/navigation'
import { cache } from 'react'

import { rarityTally } from '@/components/CosmeticSet/cosmetics'
import { heroArtwork, orderLoadouts } from '@/components/CosmeticSet/loadouts'
import prisma from '@/lib/db'

import type { CollectionCard, SetPageProps } from './collection-page'

const updatedDate = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeZone: 'UTC',
})

export const loadCollection = cache(async (login: string): Promise<SetPageProps> => {
  if (login === '') {
    notFound()
  }
  const username = login.toLowerCase()

  const user = await prisma.user.findFirst({
    select: {
      cosmeticLoadouts: {
        select: { heroId: true, heroName: true, items: true, updatedAt: true },
      },
      displayName: true,
      image: true,
      name: true,
    },
    where: { bannedAt: null, name: username },
  })

  if (!user) {
    notFound()
  }

  const { default: heroes } = await import('dotaconstants/build/heroes.json')
  const rosterSize = Object.keys(heroes).length

  const loadouts = user.cosmeticLoadouts
  let newest = loadouts.at(0)
  for (const loadout of loadouts) {
    if (newest === undefined || loadout.updatedAt > newest.updatedAt) {
      newest = loadout
    }
  }

  const counts = new Map<string, number>()
  const cards = orderLoadouts(loadouts, counts).map(({ bestRarity, itemCount, loadout }) => {
    const card: CollectionCard = {
      heroId: loadout.heroId,
      heroImg: heroArtwork(heroes, loadout.heroId, true),
      heroName: loadout.heroName,
      itemCount,
      justPlayed: loadout === newest,
      updatedIso: loadout.updatedAt.toISOString(),
      updatedLabel: updatedDate.format(loadout.updatedAt),
    }
    if (bestRarity !== null) {
      card.bestRarity = bestRarity
    }
    return card
  })
  const tally = rarityTally(counts, 4, 4)

  return {
    cards,
    displayName: user.displayName ?? user.name,
    image: user.image,
    rosterSize,
    tally,
    username: user.name,
  }
})
