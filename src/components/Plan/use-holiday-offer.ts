import { useEffect } from 'react'
import useSWR from 'swr'

import { holidayOfferResponseSchema } from '@/lib/stripe/holiday-offer'
import type { HolidayOffer } from '@/lib/stripe/holiday-offer'
import type { PricePeriod } from '@/utils/subscription'

const offerPath = '/api/stripe/holiday-offer'
const loadOffer = async (): Promise<HolidayOffer | null> => {
  const response = await fetch(offerPath, { cache: 'no-store' })
  if (!response.ok) {
    return null
  }
  const parsed = holidayOfferResponseSchema.safeParse(await response.json())
  const offer = parsed.data?.offer
  if (!offer || Date.parse(offer.startsAt) > Date.now() || Date.parse(offer.endsAt) <= Date.now()) {
    return null
  }
  return offer
}

// Campaigns can run longer than the maximum 32-bit browser timeout.
const expireAt = (deadline: number, expire: () => void) => {
  let timer: number
  const schedule = () => {
    const remaining = deadline - Date.now()
    if (remaining <= 0) {
      expire()
      return
    }
    timer = window.setTimeout(schedule, Math.min(remaining, 2_147_483_647))
  }
  schedule()
  return () => {
    window.clearTimeout(timer)
  }
}

interface OfferQuery {
  enabled: boolean
  period: PricePeriod
  userId?: string
}

export const useHolidayOffer = ({ enabled, period, userId }: OfferQuery) => {
  // Keep public previews and individual account decisions in separate cache entries.
  const { data, mutate } = useSWR(enabled ? [offerPath, userId ?? null] : null, loadOffer, {
    dedupingInterval: 30_000,
    shouldRetryOnError: false,
  })
  const endsAt = data?.endsAt
  useEffect(() => {
    const clear = () => {
      void mutate(null, false)
    }
    return endsAt === undefined ? undefined : expireAt(Date.parse(endsAt), clear)
  }, [endsAt, mutate])

  const eligible =
    enabled && period !== 'lifetime' && data?.eligiblePeriods.includes(period) === true
  return {
    clearOffer: () => {
      void mutate(null, false)
    },
    offer: eligible ? data : null,
  }
}
