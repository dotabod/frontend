import { currentSelection } from '@/components/Plan/checkout'
import { useSubscriptionContext } from '@/contexts/subscription-context'
import { getBillingSummaryInfo, isSubscriptionActive } from '@/utils/subscription'

type Plan = ReturnType<typeof useSubscriptionContext>

// A past-due subscription still has a Stripe ID but can use credit for a fresh plan.
export const canApplyGiftCredit = (plan: Plan) => {
  const live = plan.isLifetimePlan || isSubscriptionActive(plan.subscription)
  return plan.creditBalance > 0 && !live && !plan.inGracePeriod
}

const billingSummary = ({
  subscription,
  inGracePeriod,
  creditBalance,
  formattedCreditBalance,
}: Plan) => {
  const summary = getBillingSummaryInfo({
    ...subscription,
    creditBalance,
    formattedCreditBalance,
    inGracePeriod,
    status: subscription?.status,
  })

  const current = currentSelection(subscription)
  if (current === null || current.period === 'lifetime') {
    return summary
  }

  if (current.method === 'paypal') {
    return {
      ...summary,
      description:
        subscription?.cancelAtPeriodEnd === true
          ? 'Your Pro access continues until the end of this PayPal billing period.'
          : 'Your Pro subscription renews automatically through PayPal.',
    }
  }

  if (current.method === 'crypto') {
    return {
      ...summary,
      description: 'Crypto payments are manual. Pay the next invoice to keep Pro access.',
      nextStepLabel: subscription?.currentPeriodEnd ? 'Access through' : 'Next step',
      portalButtonLabel: 'View billing history',
      portalHelpText: 'Check your renewal options in the plans below.',
    }
  }

  return summary
}

export const useBillingSummary = () => {
  const plan = useSubscriptionContext()
  return {
    canApplyCredit: canApplyGiftCredit(plan),
    subscription: plan.subscription,
    summary: plan.isLoading ? null : billingSummary(plan),
  }
}
