import { dashboardMetadata } from '@/app/(dashboard)/dashboard-metadata'
import { DashboardContent } from '@/components/Dashboard/dashboard-shell'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'

import DataPage from './data-page'

export const metadata = dashboardMetadata({
  canonicalUrl: 'https://dotabod.com/dashboard/data',
  description: 'Export a copy of your Dotabod account data, or delete your account.',
  noindex: true,
  title: 'Dotabod | Your data',
})

const Page = async () => {
  await requireDashboardAccess()
  return (
    <DashboardContent>
      <DataPage />
    </DashboardContent>
  )
}

export default Page
