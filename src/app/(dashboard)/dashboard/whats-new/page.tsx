import { dashboardMetadata } from '@/app/(dashboard)/dashboard-metadata'
import { DashboardContent } from '@/components/Dashboard/dashboard-shell'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'

import WhatsNewPage from './whats-new-page'

export const metadata = dashboardMetadata({
  canonicalUrl: 'https://dotabod.com/dashboard/whats-new',
  description: 'Recent Dotabod releases, examples, and optional feature controls.',
  noindex: true,
  title: "Dotabod | What's new",
})

const Page = async () => {
  await requireDashboardAccess()
  return (
    <DashboardContent>
      <WhatsNewPage />
    </DashboardContent>
  )
}

export default Page
