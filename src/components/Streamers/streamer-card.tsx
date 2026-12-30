import Image from 'next/image'
import Link from 'next/link'
import type { FC } from 'react'

import { Badge } from '@/components/badge'
import { LinkPending } from '@/components/link-pending'
import { getRankDetail, smallMedal } from '@/lib/ranks'
import type { StreamerTier } from '@/lib/ranks'
import { formatCount } from '@/utils/format-number'

export interface StreamerSummary {
  name: string
  displayName: string | null
  image: string | null
  mmr: number
  followers: number | null
  standing: number | null
  tier: StreamerTier
  isLive: boolean
  // Relative time since the streamer's most recent tracked match (e.g. "3h ago"), shown on
  // offline cards so the roster reads as recently-active rather than stale. Null when live.
  lastMatchLabel: string | null
}

const DEFAULT_AVATAR = '/images/hero/default.png'

const RankLabel = ({ mmr, standing }: { mmr: number; standing: number | null }) => {
  if (standing !== null && standing > 0) {
    return <span className='text-sm font-medium text-gray-200'>Immortal #{standing}</span>
  }
  if (mmr > 0) {
    return <span className='text-sm font-medium text-gray-200'>{formatCount(mmr)} MMR</span>
  }
  return <span className='text-sm text-gray-400'>Unranked</span>
}

export const StreamerCard: FC<{ streamer: StreamerSummary }> = ({ streamer }) => {
  const { name, displayName, image, mmr, standing, isLive, lastMatchLabel } = streamer
  const rank = getRankDetail(mmr, standing)
  const label = displayName ?? name

  return (
    <div className='group relative flex flex-col rounded-2xl border border-white/10 bg-[#151927] p-4 transition-colors focus-within:border-purple-400 hover:border-purple-400/60'>
      <div className='flex items-start gap-3'>
        <div className='flex-shrink-0'>
          <Image
            unoptimized
            src={image === null || image === '' ? DEFAULT_AVATAR : image}
            onError={(e) => {
              if (e.currentTarget.getAttribute('src') !== DEFAULT_AVATAR) {
                e.currentTarget.src = DEFAULT_AVATAR
              }
            }}
            alt=''
            width={56}
            height={56}
            className={`h-14 w-14 rounded-full object-cover ring-2 ${
              isLive ? 'ring-red-500/60' : 'ring-white/15'
            }`}
          />
        </div>

        <div className='min-w-0 flex-grow'>
          <div className='flex items-center gap-2'>
            <Link
              href={`/${name}`}
              prefetch={false}
              className='truncate font-medium text-gray-100! after:absolute after:inset-0 hover:text-white!'
            >
              {label}
              <LinkPending className='inset-x-4 top-0' />
            </Link>
            {isLive && (
              <span className='flex flex-shrink-0 items-center gap-1 rounded-md bg-red-700 px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-white uppercase'>
                <span className='h-1.5 w-1.5 rounded-full bg-white motion-safe:animate-pulse' />
                Live
              </span>
            )}
          </div>
          <p className='truncate text-xs text-gray-400'>@{name}</p>
          {!isLive && lastMatchLabel !== null && lastMatchLabel !== '' && (
            <p className='truncate text-xs text-gray-400'>Last played {lastMatchLabel}</p>
          )}
        </div>
      </div>

      <div className='mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3'>
        <div className='flex min-h-8 min-w-0 items-center gap-2'>
          {rank !== null && (
            <Badge
              image={smallMedal(rank.myRank?.image ?? '0.png')}
              alt='Rank medal'
              width={32}
              height={32}
              className='h-8 w-8 flex-shrink-0 object-contain'
            />
          )}
          <div className='leading-tight'>
            <RankLabel mmr={mmr} standing={standing} />
          </div>
        </div>

        <a
          href={`https://twitch.tv/${name}`}
          target='_blank'
          rel='noopener noreferrer'
          className='relative z-10 flex min-h-11 flex-shrink-0 items-center rounded-md bg-purple-400/15 px-4 text-sm font-medium text-purple-200! transition-colors duration-200 hover:bg-purple-400/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-400 sm:min-h-0 sm:px-3 sm:py-1.5 sm:text-xs'
        >
          Watch
        </a>
      </div>
    </div>
  )
}
