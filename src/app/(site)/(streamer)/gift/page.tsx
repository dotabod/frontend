import { redirect } from 'next/navigation'

import { pageMetadata } from '@/lib/page-metadata'

import GiftSubscriptionPage from './gift-page'
import { readGiftQuery } from './read-gift-query'

export const dynamic = 'force-dynamic'

export const metadata = pageMetadata({
  canonicalUrl: 'https://dotabod.com/gift',
  description: 'Gift Dotabod Pro to your favorite streamer',
  title: 'Gift Dotabod Pro',
})

interface PageProps {
  searchParams: Promise<Partial<Record<string, string | string[]>>>
}

const Page = async ({ searchParams }: PageProps) => {
  const query = readGiftQuery(await searchParams)
  if ('redirect' in query) {
    redirect(query.redirect)
  }
  return <GiftSubscriptionPage canceled={query.canceled} />
}

export default Page
