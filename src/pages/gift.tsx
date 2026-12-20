import type { GetServerSidePropsContext, GetServerSidePropsResult } from 'next'
import type { ReactElement } from 'react'

import { GiftSubscriptionForm } from '@/components/Gift/GiftSubscriptionForm/gift-subscription-form'
import HomepageShell from '@/components/Homepage/homepage-shell'
import type { NextPageWithLayout } from '@/pages/_app'
import { createGiftLink } from '@/utils/gift-links'

interface GiftPageProps {
  canceled: boolean
}

const GiftSubscriptionPage: NextPageWithLayout<GiftPageProps> = ({ canceled }) => (
  <GiftSubscriptionForm canceled={canceled} />
)

export const getServerSideProps = async ({
  query,
}: Pick<GetServerSidePropsContext, 'query'>): Promise<GetServerSidePropsResult<GiftPageProps>> => {
  const { username } = query
  const canceled = query.canceled === 'true'
  if (username !== undefined && !Array.isArray(username)) {
    const destination = createGiftLink(username)
    if (destination !== '/gift') {
      return {
        redirect: {
          destination: canceled ? `${destination}?canceled=true` : destination,
          permanent: false,
        },
      }
    }
  }
  return await Promise.resolve({ props: { canceled } })
}

GiftSubscriptionPage.getLayout = function getLayout(page: ReactElement) {
  return (
    <HomepageShell
      streamerPage
      seo={{
        canonicalUrl: 'https://dotabod.com/gift',
        description: 'Gift Dotabod Pro to your favorite streamer',
        title: 'Gift Dotabod Pro',
      }}
    >
      {page}
    </HomepageShell>
  )
}

export default GiftSubscriptionPage
