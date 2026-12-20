import { z } from 'zod'

export const HOLIDAY_OFFER_UNAVAILABLE = 'HOLIDAY_OFFER_UNAVAILABLE'

const utcTimestamp = z.string().regex(z.datetimeRegex({ local: false, offset: false }))

// This is the entire public contract. Billing identifiers stay on the server.
export const holidayOfferSchema = z.object({
  code: z.string().regex(/^[a-zA-Z0-9]{1,64}$/u),
  eligiblePeriods: z
    .array(z.enum(['monthly', 'annual']))
    .min(1)
    .max(2),
  endsAt: utcTimestamp,
  label: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[\p{L}\p{M}\p{N} %$.,!?()'’+&:/–—-]+$/u),
  provider: z.literal('stripe'),
  startsAt: utcTimestamp,
})

export const holidayOfferResponseSchema = z.object({ offer: holidayOfferSchema.nullable() })

export type HolidayOffer = z.infer<typeof holidayOfferSchema>
export type HolidayOfferResponse = z.infer<typeof holidayOfferResponseSchema>
export type HolidayPeriod = HolidayOffer['eligiblePeriods'][number]
