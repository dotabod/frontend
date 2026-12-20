import type { GetServerSideProps } from 'next'
import { getToken } from 'next-auth/jwt'
import Link from 'next/link'
import type { ReactElement } from 'react'

import { Container } from '@/components/container'
import WhatsNewFeed from '@/components/Dashboard/Features/whats-new-feed'
import HomepageShell from '@/components/Homepage/homepage-shell'
import { whatsNewSorted } from '@/lib/whats-new'
import type { NextPageWithLayout } from '@/pages/_app'

const pageTitle = "What's New | Dotabod"
const pageDescription =
  'A running record of new Dotabod features, fixes, commands, and public pages.'
const canonicalUrl = 'https://dotabod.com/whats-new'

// Only choose the destination here. The dashboard enforces its own access checks.
export const getServerSideProps: GetServerSideProps = async ({ req }) => {
  const token = await getToken({ req })
  if (token) {
    return { redirect: { destination: '/dashboard/whats-new', permanent: false } }
  }
  return { props: { session: null } }
}

const WhatsNewPublic: NextPageWithLayout = () => (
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

WhatsNewPublic.getLayout = function getLayout(page: ReactElement) {
  return (
    <HomepageShell
      seo={{ canonicalUrl, description: pageDescription, ogType: 'website', title: pageTitle }}
    >
      {page}
    </HomepageShell>
  )
}

export default WhatsNewPublic
