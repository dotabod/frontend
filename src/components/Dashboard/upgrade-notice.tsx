import { Button } from 'antd'
import { CrownIcon } from 'lucide-react'
import Link from 'next/link'
import { useContext, useState } from 'react'

import { BillingNotice } from '@/components/Billing/billing-notice'
import { currentSelection } from '@/components/Plan/checkout'
import { plans } from '@/components/Plan/plans'
import { SettingsListContext } from '@/lib/hooks/use-setting-enabled'
import { SETUP_SIGNAL_KEYS } from '@/lib/setup-signal-keys'
import { trackCheckout } from '@/lib/track-checkout'
import { SUBSCRIPTION_TIERS } from '@/utils/subscription'
import type { SubscriptionRow } from '@/utils/subscription'

const STORAGE_KEY = 'upgradeNoticeDismissedAt'
const QUIET_MS = 30 * 86_400_000

const wasDismissed = () => {
  try {
    return Date.now() - Number(localStorage.getItem(STORAGE_KEY)) < QUIET_MS
  } catch {
    // Without storage a dismissal can't be remembered, so don't show it on every visit.
    return true
  }
}

const saveDismissal = () => {
  try {
    localStorage.setItem(STORAGE_KEY, String(Date.now()))
  } catch {
    // It stays closed until the next page load.
  }
}

const price = plans.find((plan) => plan.tier === SUBSCRIPTION_TIERS.PRO)?.price

const offers = {
  free: {
    body: 'Pro runs Twitch predictions for every match and adds the advanced overlays and commands. Eligible accounts get 14 days free.',
    title: 'Dotabod is working. Want it to do more?',
  },
  monthly: {
    body: `Annual is ${price?.annual} a year. Lifetime is ${price?.lifetime} once, with no renewals.`,
    title: 'Pay less for Pro',
  },
}

const offerFor = (subscription: SubscriptionRow | null, isSetUp: boolean) => {
  if ((subscription?.status ?? null) === null) {
    // Only suggest Pro once the member has seen Dotabod receive their games.
    return isSetUp ? 'free' : null
  }
  const current = currentSelection(subscription)
  const renewsMonthly =
    subscription?.status === 'ACTIVE' &&
    !subscription.cancelAtPeriodEnd &&
    current?.method === 'card' &&
    current.period === 'monthly'
  return renewsMonthly ? 'monthly' : null
}

export const UpgradeNotice = ({ subscription }: { subscription: SubscriptionRow | null }) => {
  const settings = useContext(SettingsListContext)
  const [dismissed, setDismissed] = useState(wasDismissed)
  const isSetUp = settings?.some(({ key }) => key === SETUP_SIGNAL_KEYS.gsi) === true
  const offer = offerFor(subscription, isSetUp)
  if (offer === null || dismissed) {
    return null
  }

  return (
    <BillingNotice
      icon={<CrownIcon size={18} />}
      title={offers[offer].title}
      action={
        <div className='flex flex-wrap gap-2'>
          <Link
            href='/dashboard/billing#compare-plans'
            onClick={() => {
              trackCheckout('plan_notice_click', { notice: `upgrade_${offer}` })
            }}
          >
            <Button size='small' type='primary'>
              Compare plans
            </Button>
          </Link>
          <Button
            size='small'
            type='text'
            onClick={() => {
              saveDismissal()
              setDismissed(true)
            }}
          >
            Dismiss
          </Button>
        </div>
      }
    >
      {offers[offer].body}
    </BillingNotice>
  )
}
