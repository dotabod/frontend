import { pageMetadata } from '@/lib/page-metadata'
import { pageSession } from '@/lib/server/dashboard-access'

import { errorPageProps } from './account-actions'
import AuthErrorPage from './error-page'

export const dynamic = 'force-dynamic'

export const metadata = pageMetadata({
  description: 'An error occurred while processing your request.',
  noindex: true,
  title: 'Error | Dotabod',
})

interface PageProps {
  searchParams: Promise<Partial<Record<string, string | string[]>>>
}

const Page = async ({ searchParams }: PageProps) => {
  const { error } = await searchParams
  const code = Array.isArray(error) ? error[0] : error
  return <AuthErrorPage code={code} {...await errorPageProps(error, pageSession)} />
}

export default Page
