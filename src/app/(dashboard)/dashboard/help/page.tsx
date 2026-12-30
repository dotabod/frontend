import { dashboardMetadata } from '@/app/(dashboard)/dashboard-metadata'
import { DashboardContent } from '@/components/Dashboard/dashboard-shell'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'

import TroubleshootPage from './help-page'

export const metadata = dashboardMetadata({
  canonicalUrl: 'https://dotabod.com/dashboard/help',
  description: 'Troubleshoot and resolve issues with your Dotabod setup.',
  noindex: true,
  title: 'Dotabod | Troubleshooting',
})

const Page = async () => {
  await requireDashboardAccess()
  return (
    <DashboardContent>
      <TroubleshootPage />
    </DashboardContent>
  )
}

export default Page
