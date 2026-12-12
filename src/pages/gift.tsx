import { useRouter } from 'next/router'
import { useEffect } from 'react'
import type { ReactElement } from 'react'

import { GiftSubscriptionForm } from '@/components/Gift/GiftSubscriptionForm/gift-subscription-form'
import HomepageShell from '@/components/Homepage/homepage-shell'
import type { NextPageWithLayout } from '@/pages/_app'
import { createGiftLink } from '@/utils/gift-links'

const GiftSubscriptionPage: NextPageWithLayout = () => {
  const router = useRouter()
  const { canceled } = router.query

  // Check if username is provided in the query
  useEffect(() => {
    const { username } = router.query
    if (username && typeof username === 'string' && router.pathname === '/gift') {
      void router.push(createGiftLink(username))
    }
  }, [router])

  return <GiftSubscriptionForm canceled={canceled === 'true'} />
}

GiftSubscriptionPage.getLayout = function getLayout(page: ReactElement) {
  return (
    <HomepageShell
      streamerPage
      ogImage={{
        subtitle: 'Gift Dotabod Pro to your favorite streamer',
        title: 'Gift Dotabod Pro',
      }}
      seo={{
        description: 'Gift Dotabod Pro to your favorite streamer',
        title: 'Gift Dotabod Pro',
      }}
    >
      {page}
    </HomepageShell>
  )
}

export default GiftSubscriptionPage
