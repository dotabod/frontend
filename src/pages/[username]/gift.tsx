import type { GetServerSideProps } from 'next'
import { z } from 'zod/v4'

import { GiftSubscriptionForm } from '@/components/Gift/GiftSubscriptionForm/gift-subscription-form'
import HomepageShell from '@/components/Homepage/homepage-shell'
import { ProfileSectionNav } from '@/components/profile-section-nav'
import prisma from '@/lib/db'

const usernameParamSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{1,25}$/u)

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
  const parsed = usernameParamSchema.safeParse(params?.username)
  if (!parsed.success) {
    return { notFound: true }
  }

  const user = await prisma.user.findFirst({
    select: { displayName: true, image: true, name: true },
    where: { name: parsed.data },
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
