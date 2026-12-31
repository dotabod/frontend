import type { Metadata } from 'next'

import { avatarShare, pageMetadata } from '@/lib/page-metadata'

import { loadMatchHistory } from './load-match-history'
import type { MatchHistoryQuery } from './load-match-history'
import MatchHistoryPage from './match-history-page'

export const dynamic = 'force-dynamic'

interface MatchHistoryRouteProps {
  params: Promise<{ username: string }>
  searchParams: Promise<MatchHistoryQuery>
}

const load = async ({ params, searchParams }: MatchHistoryRouteProps) => {
  const { username } = await params
  return await loadMatchHistory(decodeURIComponent(username), await searchParams)
}

export const generateMetadata = async (props: MatchHistoryRouteProps): Promise<Metadata> => {
  const { displayName, image, username } = await load(props)
  return pageMetadata({
    canonicalUrl: `https://dotabod.com/${username}/matches`,
    description: `${displayName}'s streamed Dota 2 record, hero win rates, and recent matches tracked by Dotabod.`,
    ...avatarShare(image, displayName),
    noindex: true,
    title: `${displayName}'s Dota 2 match history | Dotabod`,
  })
}

const MatchHistoryRoute = async (props: MatchHistoryRouteProps) => (
  <MatchHistoryPage {...await load(props)} />
)

export default MatchHistoryRoute
