import type { Subscription } from '@prisma/client'

type CanceledPlan = Pick<Subscription, 'cancelAtPeriodEnd' | 'status' | 'stripeSubscriptionId'> & {
  currentPeriodEnd: Date | string | null
}

/**
 * The end of a canceled PayPal plan that still gives access. PayPal cannot restart it, and a new
 * plan would bill for days that are already paid, so a new one has to wait until this date.
 */
export const paidTimeLeft = function paidTimeLeft(plan: Partial<CanceledPlan> | null): Date | null {
  const canceled = plan?.status === 'ACTIVE' && plan.cancelAtPeriodEnd === true
  if (!canceled || plan.stripeSubscriptionId?.startsWith('paypal_') !== true) {
    return null
  }
  // A missing date becomes 1970, which is never in the future.
  const end = new Date(plan.currentPeriodEnd ?? 0)
  return end > new Date() ? end : null
}
