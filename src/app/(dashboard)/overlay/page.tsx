import { dashboardMetadata } from '@/app/(dashboard)/dashboard-metadata'
import { DashboardContent } from '@/components/Dashboard/dashboard-shell'

import OverlayPage from './overlay-page'

export const metadata = dashboardMetadata({ title: 'Dotabod | Troubleshooting' })

// This preview has never needed an account, so it has no access check.
const Page = () => (
  <DashboardContent>
    <OverlayPage />
  </DashboardContent>
)

export default Page
