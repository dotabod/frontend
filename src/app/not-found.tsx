import { AppProviders } from '@/components/app-providers'
import HomepageShell from '@/components/Homepage/homepage-shell'
import { pageMetadata } from '@/lib/page-metadata'

import NotFoundPage from './not-found-page'

export const metadata = pageMetadata({
  description: 'The page you are looking for could not be found.',
  noindex: true,
  title: 'Page Not Found | Dotabod',
})

// This renders outside the group layouts, so it brings its own providers and shell.
const NotFound = () => (
  <AppProviders>
    <HomepageShell>
      <NotFoundPage />
    </HomepageShell>
  </AppProviders>
)

export default NotFound
