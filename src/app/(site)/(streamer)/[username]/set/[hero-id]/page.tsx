import type { Metadata } from 'next'

import { avatarShare, pageMetadata } from '@/lib/page-metadata'

import DetailPage from './hero-page'
import { loadHero } from './load-hero'

export const dynamic = 'force-dynamic'

interface HeroRouteProps {
  params: Promise<{ 'hero-id': string; username: string }>
}

const load = async ({ params }: HeroRouteProps) => {
  const { 'hero-id': heroId, username } = await params
  return await loadHero(decodeURIComponent(username), Number(decodeURIComponent(heroId)))
}

export const generateMetadata = async (props: HeroRouteProps): Promise<Metadata> => {
  const { displayName, heroId, heroName, image, items, username } = await load(props)
  return pageMetadata({
    canonicalUrl: `https://dotabod.com/${username}/set/${heroId}`,
    description: `${heroName} loadout: ${items.length} equipped cosmetics, each linked to the Steam Community Market.`,
    ...avatarShare(image, displayName),
    noindex: true,
    title: `${displayName}'s ${heroName} cosmetics | Dotabod`,
  })
}

const HeroRoute = async (props: HeroRouteProps) => <DetailPage {...await load(props)} />

export default HeroRoute
