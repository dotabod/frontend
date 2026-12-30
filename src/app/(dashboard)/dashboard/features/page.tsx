import { dashboardMetadata } from '@/app/(dashboard)/dashboard-metadata'
import { DashboardContent } from '@/components/Dashboard/dashboard-shell'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'

import FeaturesPage from './features-page'

export const metadata = dashboardMetadata({ title: 'Dotabod | Overview' })

const Page = async () => {
  await requireDashboardAccess()
  return (
    <DashboardContent>
      <FeaturesPage />
    </DashboardContent>
  )
}

export default Page
