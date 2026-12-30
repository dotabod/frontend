'use client'

import Link from 'next/link'

import { Container } from '@/components/container'
import WhatsNewFeed from '@/components/Dashboard/Features/whats-new-feed'
import { whatsNewSorted } from '@/lib/whats-new'

const WhatsNewPublic = () => (
  <Container className='pt-14 pb-24 sm:pt-20'>
    <div className='mx-auto max-w-5xl'>
      <header className='mb-14 max-w-3xl sm:mb-16'>
        <h1 className='m-0! text-4xl font-semibold tracking-tight text-gray-100 sm:text-5xl'>
          What&apos;s new
        </h1>
        <Link
          href='/dashboard/whats-new'
          className='mt-5 inline-block text-sm font-medium text-purple-400 hover:text-purple-300'
        >
          Sign in to manage feature access
        </Link>
      </header>

      <WhatsNewFeed entries={whatsNewSorted} readOnly />
    </div>
  </Container>
)

export default WhatsNewPublic
