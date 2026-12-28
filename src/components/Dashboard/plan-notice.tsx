import { isGiftStarted } from '@/lib/gift-started'
import type { SubscriptionRow } from '@/utils/subscription'

import { GiftEndingNotice } from './gift-ending-notice'
import { PastDueNotice } from './past-due-notice'
import { UpgradeNotice } from './upgrade-notice'

interface PlanNoticeProps {
  pathname: string
  subscription: SubscriptionRow | null
}

/** Shows at most one message about the member's plan. */
export const PlanNotice = ({ pathname, subscription }: PlanNoticeProps) => {
  if (subscription?.status === 'PAST_DUE') {
    return <PastDueNotice pathname={pathname} subscription={subscription} />
  }
  if (subscription?.status === 'ACTIVE' && isGiftStarted(subscription)) {
    return <GiftEndingNotice />
  }
  return pathname === '/dashboard/billing' ? null : <UpgradeNotice subscription={subscription} />
}
