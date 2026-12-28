import { z } from 'zod'

const giftMetadata = z.object({ isAutoApplied: z.union([z.boolean(), z.string()]) })

/** Gift credit starts a normal Stripe plan without a card, so only its metadata tells them apart. */
export const isGiftStarted = function isGiftStarted(
  plan: { metadata?: unknown } | null | undefined,
): boolean {
  const flag = giftMetadata.safeParse(plan?.metadata).data?.isAutoApplied
  return flag === true || flag === 'true'
}
