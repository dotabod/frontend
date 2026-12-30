'use client'

import { GiftSubscriptionForm } from '@/components/Gift/GiftSubscriptionForm/gift-subscription-form'
import { ProfileSectionNav } from '@/components/profile-section-nav'

export interface StreamerGiftPageProps {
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
  <>
    <ProfileSectionNav current='gift' username={username} />
    <GiftSubscriptionForm
      recipientUsername={username}
      recipientDisplayName={displayName}
      recipientImage={image}
      canceled={canceled}
    />
  </>
)

export default GiftSubscriptionPage
