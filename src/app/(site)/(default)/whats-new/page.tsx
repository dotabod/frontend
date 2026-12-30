import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { NextRequest } from 'next/server'

import { pageMetadata } from '@/lib/page-metadata'

import { whatsNewDestination } from './whats-new-destination'
import WhatsNewPublic from './whats-new-page'

const canonicalUrl = 'https://dotabod.com/whats-new'

export const dynamic = 'force-dynamic'

export const metadata = pageMetadata({
  canonicalUrl,
  description: 'A running record of new Dotabod features, fixes, commands, and public pages.',
  title: "What's New | Dotabod",
})

const Page = async () => {
  const request = new NextRequest(canonicalUrl, { headers: await headers() })
  const destination = await whatsNewDestination(request)
  if (destination !== null) {
    redirect(destination)
  }
  return <WhatsNewPublic />
}

export default Page
