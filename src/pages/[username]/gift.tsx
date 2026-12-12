import { Skeleton } from 'antd'
import { useRouter } from 'next/router'
import { useEffect } from 'react'
import type { ReactElement } from 'react'

import { GiftSubscriptionForm } from '@/components/Gift/GiftSubscriptionForm/gift-subscription-form'
import HomepageShell from '@/components/Homepage/homepage-shell'
import { ProfileSectionNav } from '@/components/profile-section-nav'
import { useGetSettingsByUsername } from '@/lib/hooks/use-update-setting'
import type { NextPageWithLayout } from '@/pages/_app'
import { Card } from '@/ui/card'

const GiftSubscriptionPage: NextPageWithLayout = () => {
  const router = useRouter()
  const { username: rawUsername, canceled } = router.query
  const username = typeof rawUsername === 'string' ? rawUsername : ''
  const { data, loading, error, notFound } = useGetSettingsByUsername()
  const profile = data as { displayName?: string }

  // Redirect to 404 if user not found
  useEffect(() => {
    if (username && !loading && (notFound || error)) {
      void router.push('/404')
    }
  }, [loading, router, notFound, error, username])

  if (loading) {
    return (
      <div className='flex items-center justify-center'>
        <Card className='w-full max-w-2xl'>
          <Skeleton active avatar paragraph={{ rows: 4 }} />
          <div className='mt-8'>
            <Skeleton.Button active block size='large' />
          </div>
          <div className='mt-6'>
            <Skeleton active paragraph={{ rows: 3 }} />
          </div>
        </Card>
      </div>
    )
  }

  return (
    <GiftSubscriptionForm
      recipientUsername={username || undefined}
      recipientDisplayName={profile?.displayName}
      canceled={canceled === 'true'}
      loading={loading}
    />
  )
}

GiftSubscriptionPage.getLayout = function getLayout(page: ReactElement) {
  const router = useRouter()
  const { username: rawUsername } = router.query
  const username = typeof rawUsername === 'string' ? rawUsername : ''

  return (
    <HomepageShell
      streamerPage
      seo={{
        description: `Support ${username || 'streamers'} by gifting them Dotabod Pro!`,
        noindex: true,
        title: `Gift a subscription to ${username || 'streamers'} - Dotabod`,
      }}
    >
      {username && <ProfileSectionNav current='gift' username={username} />}
      {page}
    </HomepageShell>
  )
}

export default GiftSubscriptionPage
