import Link from 'next/link'
import { useRouter } from 'next/router'
import type { ReactElement } from 'react'
import { useEffect } from 'react'

import HomepageShell from '@/components/Homepage/homepage-shell'
import { useTrack } from '@/lib/track'
import type { NextPageWithLayout } from '@/pages/_app'

const messages = new Map([
  [
    'ACCOUNT_BANNED',
    'Your Dotabod account has been suspended. If you believe this is a mistake, contact support.',
  ],
  ['ACCESS_DENIED', 'You do not have permission to view this page.'],
  ['MODERATOR_ACCESS_DENIED', 'Only approved moderators for this streamer can access this page.'],
  [
    'NOT_APPROVED',
    'Your account has not been approved to manage this stream. Contact the streamer to get approved.',
  ],
])

const AuthErrorPage: NextPageWithLayout = () => {
  const { query } = useRouter()
  const code = Array.isArray(query.error) ? query.error[0] : query.error
  const errorMessage =
    messages.get(code ?? '') ?? 'Something went wrong. Please try again or contact support.'
  const track = useTrack()

  useEffect(() => {
    if (code !== undefined) {
      track('auth_error', { error: errorMessage })
    }
  }, [track, errorMessage, code])

  return (
    <div
      className='grid grid-cols-1 grid-rows-[1fr_auto_1fr] lg:grid-cols-[max(50%,36rem)_1fr]'
      style={{
        minHeight: 'inherit',
      }}
    >
      <div className='mx-auto w-full max-w-7xl px-6 py-24 sm:py-32 lg:col-span-2 lg:col-start-1 lg:row-start-2 lg:px-8'>
        <div className='max-w-lg'>
          <h1 className='mt-4 text-3xl font-bold tracking-tight sm:text-5xl'>Error</h1>
          <p className='mt-6 text-base leading-7'>{errorMessage}</p>
          <div className='mt-10'>
            <Link href='/' className='text-sm leading-7 font-semibold'>
              <span aria-hidden='true'>&larr;</span> Back to home
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}

AuthErrorPage.getLayout = function getLayout(page: ReactElement) {
  return (
    <HomepageShell
      seo={{
        description: 'An error occurred while processing your request.',
        noindex: true,
        title: 'Error | Dotabod',
      }}
    >
      {page}
    </HomepageShell>
  )
}

export default AuthErrorPage
