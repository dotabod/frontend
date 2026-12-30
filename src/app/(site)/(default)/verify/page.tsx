import { Suspense } from 'react'

import { pageMetadata } from '@/lib/page-metadata'

import VerifyPage, { VerifyLoading } from './verify-page'

export const metadata = pageMetadata({
  description:
    'Verify your Twitch and Steam accounts to become Dotabod Verified and share your rank in chat!',
  noindex: true,
  title: 'Get verified | Dotabod',
})

// The page is static, so its query string is only known in the browser. The fallback is what the
// server HTML has always shown: nobody's session is known there either.
const Page = () => (
  <Suspense fallback={<VerifyLoading />}>
    <VerifyPage />
  </Suspense>
)

export default Page
