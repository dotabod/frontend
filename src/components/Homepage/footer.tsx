import Link from 'next/link'

import { Container } from '@/components/container'
import { Logomark } from '@/components/logo'
import { NavLinks } from '@/components/nav-links'
import { PrivacyChoices } from '@/components/privacy-choices'

import { QrCodeBorder } from './qr-code-border'

export const Footer = () => (
  <footer className='border-t border-white/10 bg-gray-900'>
    <Container>
      <div className='flex flex-col items-start justify-between gap-y-12 pt-16 pb-6 lg:flex-row lg:items-center lg:py-16'>
        <div>
          <div className='flex items-center text-gray-200'>
            <Logomark className='h-10 w-auto flex-none fill-cyan-500' />
            <div className='ms-4 min-w-0'>
              <p className='mb-0! text-base font-semibold'>Dotabod</p>
              <p className='mt-1! mb-0! text-sm'>Enhance Your Dota 2 Streaming Experience</p>
            </div>
          </div>
          <nav className='mt-11'>
            <div className='grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4'>
              <NavLinks bottom={true} />
            </div>
          </nav>
        </div>
        <div className='group relative -mx-4 flex items-center self-stretch p-4 transition-colors hover:bg-gray-800 sm:self-auto sm:rounded-2xl lg:mx-0 lg:self-auto lg:p-6'>
          <div className='relative flex h-24 w-24 flex-none items-center justify-center'>
            <QrCodeBorder className='absolute inset-0 h-full w-full stroke-gray-300 transition-colors group-hover:stroke-red-500' />
            <Logomark className='h-16 w-16' />
          </div>
          <div className='ms-8 min-w-0 lg:max-w-64'>
            <p className='mb-0! text-base font-semibold'>
              <Link href='/dashboard' prefetch={false} className='text-gray-200!'>
                <span className='absolute inset-0 sm:rounded-2xl' />
                <span>Be a better streamer</span>
              </Link>
            </p>
            <p className='mt-1! mb-0! text-sm text-gray-300'>
              Login to our dashboard to get started.
            </p>
          </div>
        </div>
      </div>
      <div className='border-t border-white/10 py-4 text-center text-xs text-gray-400'>
        <PrivacyChoices />
        <p className='mt-3!'>
          Dota 2 and the Dota 2 logo are registered trademarks of Valve Corporation. This site is
          not affiliated with Valve Corporation.
        </p>
      </div>
    </Container>
  </footer>
)
