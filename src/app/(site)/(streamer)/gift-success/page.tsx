import { pageMetadata } from '@/lib/page-metadata'
import { reportError } from '@/lib/report-error'
import { stripe } from '@/lib/stripe-server'

import GiftSuccessPage from './gift-success-page'
import type { GiftSuccessProps } from './gift-success-page'

export const dynamic = 'force-dynamic'

export const metadata = pageMetadata({
  canonicalUrl: 'https://dotabod.com/gift-success',
  description: 'Your gift has been sent successfully.',
  noindex: true,
  title: 'Gift Sent Successfully | Dotabod',
})

const giftMonths = (lineItem: number | null | undefined, metadataQuantity?: string) => {
  const months = lineItem ?? Number(metadataQuantity)
  return Number.isSafeInteger(months) && months > 0 ? months : 1
}

const loadGift = async (sessionId: string | string[] | undefined): Promise<GiftSuccessProps> => {
  const fallback: GiftSuccessProps = {
    giftMessage: '',
    quantity: 1,
    recipient: '',
    senderName: 'Anonymous',
  }

  if (sessionId === undefined || Array.isArray(sessionId) || sessionId === '') {
    return fallback
  }

  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ['line_items'],
    })

    if (session.metadata?.isGift !== 'true') {
      return fallback
    }

    // Prefer the real purchased quantity from the line item, since Stripe's
    // adjustable quantity lets the buyer change it during checkout.
    const quantity = giftMonths(
      session.line_items?.data[0]?.quantity,
      session.metadata.giftQuantity,
    )

    return {
      giftMessage: session.metadata.giftMessage || '',
      quantity,
      recipient: session.metadata.recipientDisplayName || session.metadata.recipientUsername || '',
      senderName: session.metadata.giftSenderName || 'Anonymous',
    }
  } catch (error) {
    reportError('Could not load the gift confirmation', error)
    return fallback
  }
}

interface PageProps {
  searchParams: Promise<Partial<Record<string, string | string[]>>>
}

const Page = async ({ searchParams }: PageProps) => {
  const { session_id: sessionId } = await searchParams
  return <GiftSuccessPage {...await loadGift(sessionId)} />
}

export default Page
