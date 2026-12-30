import { dashboardMetadata } from '@/app/(dashboard)/dashboard-metadata'
import { DashboardContent } from '@/components/Dashboard/dashboard-shell'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'

import ManageChannel from './manage-channel-page'

export const metadata = dashboardMetadata({
  canonicalUrl: 'https://dotabod.com/dashboard/admin/manage-channel',
  description: 'Manage the channel for a Dotabod user.',
  noindex: true,
  title: 'Manage Channel | Dotabod Dashboard',
})

const Page = async () => {
  await requireDashboardAccess({ requireAdmin: true })
  return (
    <DashboardContent>
      <ManageChannel />
    </DashboardContent>
  )
}

export default Page
