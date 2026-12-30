import { redirect } from 'next/navigation'

import { pageMetadata } from '@/lib/page-metadata'
import { pageSession } from '@/lib/server/dashboard-access'

import { loginDestination } from './login-destination'
import LoginPage from './login-page'

export const dynamic = 'force-dynamic'

export const metadata = pageMetadata({
  description:
    'Sign in to your Dotabod account to access your dashboard and manage your Dota 2 streaming tools.',
  noindex: true,
  title: 'Sign In | Dotabod',
})

interface PageProps {
  searchParams: Promise<Partial<Record<string, string | string[]>>>
}

const Page = async ({ searchParams }: PageProps) => {
  const destination = loginDestination(await pageSession())
  if (destination !== null) {
    redirect(destination)
  }
  const query = await searchParams
  return (
    <LoginPage
      errorCode={[query.error ?? ''].flat()[0]}
      relinkTwitch={JSON.stringify(query).toLowerCase().includes('setup-scopes')}
    />
  )
}

export default Page
