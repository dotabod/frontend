import { createGiftLink } from '@/utils/gift-links'

type GiftQuery = Partial<Record<'canceled' | 'username', string | string[]>>

/** A named streamer has their own gift page. Anything else stays on the generic one. */
export const readGiftQuery = ({
  canceled: canceledParam,
  username,
}: GiftQuery): { redirect: string } | { canceled: boolean } => {
  const canceled = canceledParam === 'true'
  if (username !== undefined && !Array.isArray(username)) {
    const destination = createGiftLink(username)
    if (destination !== '/gift') {
      return { redirect: canceled ? `${destination}?canceled=true` : destination }
    }
  }
  return { canceled }
}
