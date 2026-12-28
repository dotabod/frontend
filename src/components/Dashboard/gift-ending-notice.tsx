import { Button } from 'antd'
import { GiftIcon } from 'lucide-react'
import useSWR from 'swr'

import { BillingNotice } from '@/components/Billing/billing-notice'
import { useBillingPortal } from '@/lib/hooks/use-billing-portal'
import { giftRenewalSchema } from '@/lib/stripe/gift-renewal'
import { trackCheckout } from '@/lib/track-checkout'
import { formatDate } from '@/utils/format-date'

const NOTICE_DAYS = 14

// Null unless the gift ends soon.
const loadEndDate = async (path: string): Promise<Date | null> => {
  const response = await fetch(path)
  if (!response.ok) {
    return null
  }
  const endsAt = giftRenewalSchema.safeParse(await response.json()).data?.endsAt ?? null
  if (endsAt === null) {
    return null
  }
  const end = new Date(endsAt)
  return end.getTime() - Date.now() > NOTICE_DAYS * 86_400_000 ? null : end
}

export const GiftEndingNotice = () => {
  const { handlePortalAccess, isLoading } = useBillingPortal()
  const { data: endsAt } = useSWR('/api/stripe/gift-renewal', loadEndDate, {
    revalidateOnFocus: false,
    shouldRetryOnError: false,
  })
  if (!endsAt) {
    return null
  }

  return (
    <BillingNotice
      tone='warning'
      icon={<GiftIcon size={18} />}
      title={`Your gifted Pro ends on ${formatDate(endsAt)}`}
      action={
        <Button
          size='small'
          type='primary'
          loading={isLoading}
          onClick={() => {
            trackCheckout('plan_notice_click', { notice: 'gift_ending' })
            void handlePortalAccess('payment_method_update')
          }}
        >
          Add a card
        </Button>
      }
    >
      Add a card in Stripe to keep Pro. Your plan then renews automatically until you cancel.
    </BillingNotice>
  )
}
