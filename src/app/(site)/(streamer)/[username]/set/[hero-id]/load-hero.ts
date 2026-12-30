import { notFound } from 'next/navigation'
import { cache } from 'react'

import { heroArtwork, orderLoadouts, readCosmetics } from '@/components/CosmeticSet/loadouts'
import prisma from '@/lib/db'

import type { DetailPageProps } from './hero-page'

const updatedDate = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
})

export const loadHero = cache(async (login: string, heroId: number): Promise<DetailPageProps> => {
  if (login === '' || !Number.isInteger(heroId)) {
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

  const ordered = orderLoadouts(user.cosmeticLoadouts)
  const idx = ordered.findIndex(({ loadout }) => loadout.heroId === heroId)
  if (idx === -1) {
    notFound()
  }

  const current = ordered[idx].loadout
  const prevSib = ordered[idx - 1]?.loadout
  const nextSib = ordered[idx + 1]?.loadout

  const { default: heroes } = await import('dotaconstants/build/heroes.json')

  return {
    displayName: user.displayName ?? user.name,
    heroId: current.heroId,
    heroImage: heroArtwork(heroes, current.heroId),
    heroName: current.heroName,
    image: user.image ?? null,
    items: readCosmetics(current.items),
    next: nextSib === undefined ? null : { heroId: nextSib.heroId, heroName: nextSib.heroName },
    position: idx + 1,
    prev: prevSib === undefined ? null : { heroId: prevSib.heroId, heroName: prevSib.heroName },
    total: ordered.length,
    updatedIso: current.updatedAt.toISOString(),
    updatedLabel: updatedDate.format(current.updatedAt),
    username: user.name,
  }
})
