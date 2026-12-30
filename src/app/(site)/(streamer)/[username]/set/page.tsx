import type { Metadata } from 'next'

import { avatarShare, pageMetadata } from '@/lib/page-metadata'

import SetPage from './collection-page'
import { loadCollection } from './load-collection'

export const dynamic = 'force-dynamic'

interface CollectionRouteProps {
  params: Promise<{ username: string }>
}

const load = async ({ params }: CollectionRouteProps) => {
  const { username } = await params
  return await loadCollection(decodeURIComponent(username))
}

export const generateMetadata = async (props: CollectionRouteProps): Promise<Metadata> => {
  const { cards, displayName, image, username } = await load(props)
  return pageMetadata({
    canonicalUrl: `https://dotabod.com/${username}/set`,
    description:
      cards.length > 0
        ? `${cards.length} heroes collected, each with the cosmetic set ${displayName} equipped on stream.`
        : `${displayName}'s hero cosmetic collection on Dotabod.`,
    ...avatarShare(image, displayName),
    noindex: true,
    title: `${displayName}'s hero cosmetic collection | Dotabod`,
  })
}

const CollectionRoute = async (props: CollectionRouteProps) => <SetPage {...await load(props)} />

export default CollectionRoute
