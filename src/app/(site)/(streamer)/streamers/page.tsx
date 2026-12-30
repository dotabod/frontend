import type { StreamerSummary } from '@/components/Streamers/streamer-card'
import { serializeJsonLd } from '@/lib/json-ld'
import { pageMetadata } from '@/lib/page-metadata'

import { loadStreamers } from './load-streamers'
import StreamersPage from './streamers-page'

export const dynamic = 'force-dynamic'

export const metadata = pageMetadata({
  canonicalUrl: 'https://dotabod.com/streamers',
  description:
    'Browse Dota 2 streamers using Dotabod, grouped by rank from Herald to the Immortal leaderboard. See who is live on Twitch right now and find someone at your level to watch.',
  title: 'Dota 2 streamers using Dotabod',
})

// ItemList structured data so search engines read the directory as a list of streamer
// profiles. Capped so the markup stays small; the full roster is still in the HTML.
const directoryJsonLd = (streamers: StreamerSummary[]) => {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: streamers.slice(0, 50).map((streamer, index) => ({
        '@type': 'ListItem',
        item: {
          '@type': 'ProfilePage',
          image: streamer.image === '' ? undefined : (streamer.image ?? undefined),
          name: streamer.displayName ?? streamer.name,
          url: `https://dotabod.com/${streamer.name}`,
        },
        position: index + 1,
      })),
    },
    name: 'Dota 2 streamers using Dotabod',
    url: 'https://dotabod.com/streamers',
  }
  return serializeJsonLd(jsonLd)
}

const StreamersRoute = async () => {
  const { live, roster } = await loadStreamers()
  return (
    <>
      <script type='application/ld+json'>{directoryJsonLd([...live, ...roster])}</script>
      <StreamersPage live={live} roster={roster} />
    </>
  )
}

export default StreamersRoute
