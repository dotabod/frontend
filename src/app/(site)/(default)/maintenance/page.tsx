import { pageMetadata } from '@/lib/page-metadata'

import MaintenancePage from './maintenance-page'

export const metadata = pageMetadata({
  description: 'Dotabod is currently undergoing scheduled maintenance. Please check back later.',
  noindex: true,
  title: 'Maintenance | Dotabod',
})

const Page = () => <MaintenancePage />

export default Page
