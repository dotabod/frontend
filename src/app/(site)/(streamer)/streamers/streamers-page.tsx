'use client'

import { Empty } from 'antd'

import { Container } from '@/components/container'
import type { StreamerSummary } from '@/components/Streamers/streamer-card'
import { StreamersDirectory } from '@/components/Streamers/streamers-directory'
import { formatCount } from '@/utils/format-number'

export interface StreamersPageProps {
  live: StreamerSummary[]
  roster: StreamerSummary[]
}

const streamerCount = (count: number) =>
  `${formatCount(count)} ${count === 1 ? 'streamer' : 'streamers'}`

const StreamersPage = ({ live, roster }: StreamersPageProps) => {
  const liveCount = live.length
  const trackedCount = live.length + roster.length

  return (
    <>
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

export default StreamersPage
