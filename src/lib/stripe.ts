import { z } from 'zod'

import { HOLIDAY_OFFER_UNAVAILABLE } from '@/lib/stripe/holiday-offer'
import { LIVE_SUBSCRIPTION_CODE } from '@/lib/stripe/live-subscription'

export class HolidayOfferUnavailableError extends Error {
  constructor() {
    super('This holiday offer is no longer available. Review the price before trying again.')
    this.name = 'HolidayOfferUnavailableError'
  }
}

const conflictSchema = z.object({ code: z.string() })
const portalResponseSchema = z.object({ url: z.string().min(1) })

// The user already has a live card plan, so the checkout endpoint refuses to start a second one.
// Their billing portal is where the existing plan gets a new card or a different period.
const openBillingPortal = async function openBillingPortal(): Promise<{ url: string }> {
  const response = await fetch('/api/stripe/portal', { method: 'POST' })

  if (!response.ok) {
    throw new Error('Failed to open the billing portal')
  }

  return portalResponseSchema.parse(await response.json())
}

export const createCheckoutSession = async function createCheckoutSession(
  priceId: string,
  userId: string,
  paymentMethod?: string,
  expectHolidayOffer?: true,
): Promise<{ url: string }> {
  const response = await fetch('/api/stripe/create-checkout', {
    body: JSON.stringify({ expectHolidayOffer, paymentMethod, priceId, userId }),
    headers: {
      'Content-Type': 'application/json',
    },
    method: 'POST',
  })

  if (response.status === 409) {
    const conflict = conflictSchema.safeParse(await response.json().catch(() => null))
    if (conflict.data?.code === LIVE_SUBSCRIPTION_CODE) {
      return await openBillingPortal()
    }
    if (conflict.data?.code === HOLIDAY_OFFER_UNAVAILABLE) {
      throw new HolidayOfferUnavailableError()
    }
  }

  if (!response.ok) {
    throw new Error('Failed to create checkout session')
  }

  return portalResponseSchema.parse(await response.json())
}
