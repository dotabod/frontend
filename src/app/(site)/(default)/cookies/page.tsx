import { pageMetadata } from '@/lib/page-metadata'

import CookiePolicyPage from './cookies-page'

export const metadata = pageMetadata({
  canonicalUrl: 'https://dotabod.com/cookies',
  description: 'Which cookies Dotabod uses, what they do, and how to change your choices.',
  title: 'Cookie Policy | Dotabod',
})

const Page = () => <CookiePolicyPage />

export default Page
