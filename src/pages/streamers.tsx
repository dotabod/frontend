import type { Prisma } from '@prisma/client'
import { Empty } from 'antd'
import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import type { ReactElement } from 'react'

import { Container } from '@/components/container'
import HomepageShell from '@/components/Homepage/homepage-shell'
import type { StreamerSummary } from '@/components/Streamers/streamer-card'
import { StreamersDirectory } from '@/components/Streamers/streamers-directory'
import prisma from '@/lib/db'
import { serializeJsonLd } from '@/lib/json-ld'
import { tierForRank } from '@/lib/ranks'
import type { NextPageWithLayout } from '@/pages/_app'
import { formatCount } from '@/utils/format-number'

interface StreamersPageProps {
  live: StreamerSummary[]
  roster: StreamerSummary[]
}

interface StreamAccount {
  steam32Id: number
  mmr: number
  leaderboard_rank: number | null
}

interface StreamerRow {
  name: string
  displayName: string | null
  image: string | null
  mmr: number
  followers: number | null
  steam32Id: number | null
  SteamAccount: StreamAccount[]
  matches: { updated_at: Date | null }[]
}

// Compact relative time ("just now", "3h ago", "2d ago") computed on the server against a
// single `now`, so offline cards read as recently-active without any client date use.
const formatRelativeAgo = (from: Date, now: number): string => {
  const sec = Math.max(0, Math.floor((now - from.getTime()) / 1000))
  if (sec < 60) {
    return 'just now'
  }
  const min = Math.floor(sec / 60)
  if (min < 60) {
    return `${min}m ago`
  }
  const hr = Math.floor(min / 60)
  if (hr < 24) {
    return `${hr}h ago`
  }
  const day = Math.floor(hr / 24)
  if (day < 7) {
    return `${day}d ago`
  }
  return `${Math.floor(day / 7)}w ago`
}

// Prefer the primary account's positive values. Fill any gaps independently
// with the highest MMR and the lowest positive standing across linked accounts.
const pickRank = (user: StreamerRow) => {
  let primary: StreamAccount | undefined
  let bestMmr = 0
  let bestStanding: number | null = null
  for (const account of user.SteamAccount) {
    if (account.steam32Id === user.steam32Id) {
      primary = account
    }
    bestMmr = Math.max(bestMmr, account.mmr)
    const rank = account.leaderboard_rank
    if (rank !== null && rank > 0 && (bestStanding === null || rank < bestStanding)) {
      bestStanding = rank
    }
  }
  const primaryMmr = primary?.mmr ?? 0
  const primaryStanding = primary?.leaderboard_rank ?? 0
  const fallbackMmr = bestMmr > 0 ? bestMmr : user.mmr
  return {
    mmr: primaryMmr > 0 ? primaryMmr : fallbackMmr,
    standing: primaryStanding > 0 ? primaryStanding : bestStanding,
  }
}

const toSummary = (user: StreamerRow, isLive: boolean, now: number): StreamerSummary => {
  const { mmr, standing } = pickRank(user)
  const lastMatch = user.matches[0]?.updated_at
  return {
    displayName: user.displayName,
    followers: user.followers,
    image: user.image,
    isLive,
    lastMatchLabel: isLive || !lastMatch ? null : formatRelativeAgo(lastMatch, now),
    mmr,
    name: user.name,
    standing,
    tier: tierForRank(mmr, standing),
  }
}

const streamerCount = (count: number) =>
  `${formatCount(count)} ${count === 1 ? 'streamer' : 'streamers'}`

const StreamersPage: NextPageWithLayout<StreamersPageProps> = ({ live, roster }) => {
  const liveCount = live.length
  const trackedCount = live.length + roster.length

  // ItemList structured data so search engines read the directory as a list of streamer
  // profiles. Capped so the markup stays small; the full roster is still in the HTML.
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: Array.from({ length: Math.min(trackedCount, 50) }, (_, index) => {
        const streamer = index < liveCount ? live[index] : roster[index - liveCount]
        return {
          '@type': 'ListItem',
          item: {
            '@type': 'ProfilePage',
            image: streamer.image === '' ? undefined : (streamer.image ?? undefined),
            name: streamer.displayName ?? streamer.name,
            url: `https://dotabod.com/${streamer.name}`,
          },
          position: index + 1,
        }
      }),
    },
    name: 'Dota 2 streamers using Dotabod',
    url: 'https://dotabod.com/streamers',
  }

  return (
    <>
      <Head>
        <script type='application/ld+json'>{serializeJsonLd(jsonLd)}</script>
      </Head>

      <header className='overflow-hidden border-b border-white/10 bg-[#101321] bg-[radial-gradient(ellipse_at_80%_20%,rgba(120,65,222,0.18),transparent_60%)]'>
        <Container className='py-7 sm:py-10'>
          <h1 className='text-3xl font-semibold tracking-tight text-white sm:text-4xl'>
            Dota 2 streamers
          </h1>
          <p className='mt-2 text-sm text-gray-300'>
            {liveCount === 0
              ? 'No one is playing right now'
              : `${streamerCount(liveCount)} playing now`}
            {trackedCount > 0 ? ` · ${streamerCount(trackedCount)} tracked` : ''}
          </p>
        </Container>
      </header>

      <Container className='py-7 pb-14 sm:py-9'>
        {trackedCount === 0 ? (
          <div className='py-16'>
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={
                <span className='text-gray-400'>No streamers to show yet. Check back soon.</span>
              }
            />
          </div>
        ) : (
          <StreamersDirectory live={live} roster={roster} />
        )}
      </Container>
    </>
  )
}

StreamersPage.getLayout = function getLayout(page: ReactElement) {
  return (
    <HomepageShell
      streamerPage
      seo={{
        canonicalUrl: 'https://dotabod.com/streamers',
        description:
          'Browse Dota 2 streamers using Dotabod, grouped by rank from Herald to the Immortal leaderboard. See who is live on Twitch right now and find someone at your level to watch.',
        title: 'Dota 2 streamers using Dotabod',
      }}
    >
      {page}
    </HomepageShell>
  )
}

export default StreamersPage

const streamerSelect = {
  SteamAccount: {
    select: { leaderboard_rank: true, mmr: true, steam32Id: true },
  },
  displayName: true,
  followers: true,
  image: true,
  // Most recent tracked match, used to show "last played" on offline cards.
  matches: {
    orderBy: { updated_at: 'desc' },
    select: { updated_at: true },
    take: 1,
  },
  mmr: true,
  name: true,
  steam32Id: true,
} satisfies Prisma.UserSelect

export const getServerSideProps: GetServerSideProps<StreamersPageProps> = async ({ res }) => {
  // Cache at the edge so crawlers and bursts of visitors hit a warm response instead of the DB.
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300')

  const now = Date.now()
  // Live: online AND a tracked match updated within the recency window, so we only badge
  // streamers actually playing right now (mirrors the homepage featured-users query).
  const liveMatchCutoff = new Date(now - 15 * 60 * 1000)
  // Roster: anyone opted-in who has played recently, so the page is never empty for visitors
  // or crawlers even when nobody is live.
  const recentCutoff = new Date(now - 30 * 24 * 60 * 60 * 1000)

  const [liveUsers, rosterUsers] = await Promise.all([
    prisma.user.findMany({
      select: streamerSelect,
      where: {
        bannedAt: null,
        hideFromLeaderboard: false,
        matches: { some: { updated_at: { gte: liveMatchCutoff } } },
        stream_online: true,
      },
    }),
    prisma.user.findMany({
      orderBy: { followers: 'desc' },
      select: streamerSelect,
      take: 300,
      where: {
        bannedAt: null,
        hideFromLeaderboard: false,
        matches: { some: { updated_at: { gte: recentCutoff } } },
        // Keep the offline roster disjoint from the live section.
        stream_online: false,
      },
    }),
  ])

  return {
    props: {
      live: liveUsers.map((user) => toSummary(user, true, now)),
      roster: rosterUsers.map((user) => toSummary(user, false, now)),
    },
  }
}
