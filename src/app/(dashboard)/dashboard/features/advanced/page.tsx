import { dashboardMetadata } from '@/app/(dashboard)/dashboard-metadata'
import { DashboardContent } from '@/components/Dashboard/dashboard-shell'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'

import AdvancedPage from './advanced-page'

export const metadata = dashboardMetadata({ title: 'Dotabod | Advanced features' })

const Page = async () => {
  await requireDashboardAccess()
  return (
    <DashboardContent>
      <AdvancedPage />
    </DashboardContent>
  )
}

export default Page
