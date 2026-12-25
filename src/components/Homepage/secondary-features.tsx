import { Popover } from 'antd'
import { SparklesIcon } from 'lucide-react'
import Image from 'next/image'
import React from 'react'

import { Container } from '@/components/container'
import CommandDetail from '@/components/Dashboard/command-detail'
import { BentoCard, BentoGrid } from '@/components/magicui/bento-grid'
import type { BentoGridItemProps } from '@/components/magicui/bento-grid'
import TwitchChat from '@/components/twitch-chat'
import { Settings } from '@/lib/default-settings'

import { Card } from '../card'
import { chatterInfo } from '../Dashboard/Features/chatter-info'

const FeaturePreview = ({ children }: { children: React.ReactNode }) => (
  <Popover trigger='click' styles={{ root: { maxWidth: 'calc(100vw - 2rem)' } }} content={children}>
    <button
      type='button'
      className='flex min-h-9 cursor-pointer items-center gap-1.5 text-sm font-medium text-purple-300 hover:text-purple-200'
    >
      <SparklesIcon className='text-purple-200' size={16} aria-hidden />
      Preview
    </button>
  </Popover>
)

const features = [
  {
    background: (
      <div className='flex flex-col items-center justify-center'>
        {CommandDetail[Settings.commandWL].response({}, false)}
        <Image
          src='/images/dashboard/wl-overlay.webp'
          width={534}
          height={349}
          alt=''
          className='mt-3 h-28 w-full rounded-md object-cover object-bottom'
        />
      </div>
    ),
    cta: (
      <FeaturePreview>
        <Image
          alt='Win/loss overlay'
          width={534}
          height={349}
          src='/images/dashboard/wl-overlay.webp'
        />
      </FeaturePreview>
    ),
    description:
      'Instantly display your ranked or unranked win-loss record, current MMR, and progress to next rank on stream with one simple command.',
    name: 'Win/loss overlay',
  },
  {
    background: (
      <div className='flex flex-col items-center justify-center'>
        {CommandDetail[Settings.commandMmr].response()}
        <div className='mt-3 flex flex-wrap justify-center gap-3'>
          <Card className='self-center rounded-md!'>
            <Image src='/images/ranks/61.webp' width={82} height={82} alt='Ancient 1' />
            <span className='-mt-3 text-lg tabular-nums'>3,860 MMR</span>
          </Card>
          <Card className='self-center rounded-md!'>
            <Image src='/images/ranks/92.webp' width={82} height={82} alt='Immortal' />
            <span className='-mt-1 text-lg'>#1</span>
            <span className='text-base tabular-nums'>13,150 MMR</span>
          </Card>
        </div>
      </div>
    ),
    cta: (
      <FeaturePreview>
        <Image
          alt='MMR tracker'
          width={534}
          height={301}
          src='/images/dashboard/mmr-tracker.webp'
        />
      </FeaturePreview>
    ),
    description: 'Show off your current rank, or leaderboard standing on stream.',
    name: 'MMR badge and tracking',
  },
  {
    background: (
      <div className='flex flex-col items-center justify-center'>
        {CommandDetail[Settings.commandSmurfs].response()}
      </div>
    ),
    description:
      'Immediately identify smurfs by displaying the lifetime matches of players in your current game.',
    name: 'Smurf detection',
  },
  {
    background: (
      <div className='flex flex-col items-center justify-center'>
        <TwitchChat
          responses={[
            chatterInfo.smoke.message,
            chatterInfo.passiveDeath.message,
            chatterInfo.pause.message,
            chatterInfo.powerTreads.message,
          ]}
        />
      </div>
    ),
    description: 'Choose which game events trigger messages in Twitch chat.',
    name: 'In-game chat alerts',
  },
  {
    background: (
      <div className='flex flex-col items-center justify-center'>
        <TwitchChat
          responses={[
            <React.Fragment key={1}>
              <span>{chatterInfo.roshanKilled.message}</span>
            </React.Fragment>,
            <React.Fragment key={2}>
              <span>{chatterInfo.roshPickup.message}</span>
            </React.Fragment>,
          ]}
        />
      </div>
    ),
    cta: (
      <FeaturePreview>
        <div className='flex max-h-[75dvh] flex-col items-center gap-3 overflow-y-auto text-white [&_img]:shrink-0'>
          <Image
            alt='aegis timer'
            width={372}
            height={133}
            src='/images/dashboard/just-aegis-timer.webp'
          />
          <span>Aegis timer</span>
          <Image
            alt='rosh timer'
            width={336}
            height={281}
            src='/images/dashboard/rosh-timer.webp'
          />
          <span>Roshan timer</span>
        </div>
      </FeaturePreview>
    ),
    description: 'Automatic timers clearly showing Roshan respawn windows and Aegis pickups.',
    name: 'Roshan and Aegis timers',
  },
  {
    background: (
      <div className='flex flex-col items-center justify-center'>
        {CommandDetail[Settings.commandGM].response()}
      </div>
    ),
    description: CommandDetail[Settings.commandGM].description,
    name: 'In-game medals',
  },
] satisfies BentoGridItemProps[]

export const SecondaryFeatures = () => (
  <section
    id='secondary-features'
    aria-label='More Dotabod features'
    className='border-y border-white/8 bg-gray-900/45 py-14 sm:py-20'
  >
    <Container>
      <div className='mb-8 max-w-2xl'>
        <h2 className='mb-0! text-3xl leading-tight font-semibold! tracking-[-0.04em] text-balance text-white sm:text-4xl'>
          Match stats for your viewers
        </h2>
        <p className='mt-3! text-base text-gray-300 sm:text-lg'>
          Show your rank, track wins and call out key moments in chat.
        </p>
      </div>
      <BentoGrid>
        {features.map((feature) => (
          <BentoCard key={feature.name} {...feature} />
        ))}
      </BentoGrid>
    </Container>
  </section>
)
