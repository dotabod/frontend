import { dashboardMetadata } from '@/app/(dashboard)/dashboard-metadata'
import { DashboardContent } from '@/components/Dashboard/dashboard-shell'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'

import OverlayFeaturesPage from './overlay-features-page'

export const metadata = dashboardMetadata({ title: 'Dotabod | Overlay features' })

const Page = async () => {
  await requireDashboardAccess()
  return (
    <DashboardContent>
      <OverlayFeaturesPage />
    </DashboardContent>
  )
}

export default Page
