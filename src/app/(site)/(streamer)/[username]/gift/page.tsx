import type { Metadata } from 'next'

import { avatarShare, pageMetadata } from '@/lib/page-metadata'
import { sharePage } from '@/lib/server/page-policy'

import GiftSubscriptionPage from './gift-page'
import { loadRecipient } from './load-recipient'

export const dynamic = 'force-dynamic'

interface GiftRouteProps {
  params: Promise<{ username: string }>
  searchParams: Promise<{ canceled?: string | string[] }>
}

const load = async ({ params }: Pick<GiftRouteProps, 'params'>) => {
  const { username } = await params
  return await loadRecipient(decodeURIComponent(username))
}

export const generateMetadata = async (props: GiftRouteProps): Promise<Metadata> => {
  const { displayName, image, username } = await load(props)
  return pageMetadata({
    canonicalUrl: `https://dotabod.com/${username}/gift`,
    description: `Support ${displayName} by gifting them Dotabod Pro.`,
    ...avatarShare(image, displayName),
    noindex: true,
    title: `Gift Dotabod Pro to ${displayName} | Dotabod`,
  })
}

const GiftRoute = async (props: GiftRouteProps) => {
  const recipient = await load(props)
  const query = await props.searchParams
  const canceled = query.canceled === 'true'
  if (!canceled) {
    sharePage('public, s-maxage=300, stale-while-revalidate=3600')
  }
  return <GiftSubscriptionPage {...recipient} canceled={canceled} />
}

export default GiftRoute
