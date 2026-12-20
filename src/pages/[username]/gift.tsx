import type { GetServerSideProps } from 'next'

import { GiftSubscriptionForm } from '@/components/Gift/GiftSubscriptionForm/gift-subscription-form'
import HomepageShell from '@/components/Homepage/homepage-shell'
import { ProfileSectionNav } from '@/components/profile-section-nav'
import { normalizeProfileLogin } from '@/components/profile-sections'
import prisma from '@/lib/db'

interface StreamerGiftPageProps {
  canceled: boolean
  displayName: string
  image: string | null
  username: string
}

const GiftSubscriptionPage = ({
  canceled,
  displayName,
  image,
  username,
}: StreamerGiftPageProps) => (
  <HomepageShell
    streamerPage
    seo={{
      canonicalUrl: `https://dotabod.com/${username}/gift`,
      description: `Support ${displayName} by gifting them Dotabod Pro.`,
      noindex: true,
      title: `Gift Dotabod Pro to ${displayName} | Dotabod`,
    }}
  >
    <ProfileSectionNav current='gift' username={username} />
    <GiftSubscriptionForm
      recipientUsername={username}
      recipientDisplayName={displayName}
      recipientImage={image}
      canceled={canceled}
    />
  </HomepageShell>
)

export const getServerSideProps: GetServerSideProps<StreamerGiftPageProps> = async ({
  params,
  query,
  res,
}) => {
  const login = normalizeProfileLogin(params?.username)
  if (login === null) {
    return { notFound: true }
  }

  const user = await prisma.user.findFirst({
    select: { displayName: true, image: true, name: true },
    where: { name: login },
  })
  if (user === null) {
    return { notFound: true }
  }

  const canceled = query.canceled === 'true'
  res.setHeader(
    'Cache-Control',
    canceled ? 'private, no-store' : 'public, s-maxage=300, stale-while-revalidate=3600',
  )

  return {
    props: {
      canceled,
      displayName: user.displayName ?? user.name,
      image: user.image,
      username: user.name,
    },
  }
}

export default GiftSubscriptionPage
