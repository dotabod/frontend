import { dashboardMetadata } from '@/app/(dashboard)/dashboard-metadata'
import { DashboardContent } from '@/components/Dashboard/dashboard-shell'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'

import ModeratorsPage from './managers-page'

export const metadata = dashboardMetadata({
  canonicalUrl: 'https://dotabod.com/dashboard/managers',
  description: 'Manage moderators and channel managers for your Dotabod account.',
  noindex: true,
  title: 'Dotabod | Team access',
})

const Page = async () => {
  await requireDashboardAccess()
  return (
    <DashboardContent>
      <ModeratorsPage />
    </DashboardContent>
  )
}

export default Page
