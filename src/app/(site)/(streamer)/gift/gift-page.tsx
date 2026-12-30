'use client'

import { GiftSubscriptionForm } from '@/components/Gift/GiftSubscriptionForm/gift-subscription-form'

const GiftSubscriptionPage = ({ canceled }: { canceled: boolean }) => (
  <GiftSubscriptionForm canceled={canceled} />
)

export default GiftSubscriptionPage
