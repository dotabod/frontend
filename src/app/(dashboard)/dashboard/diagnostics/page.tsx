import { dashboardMetadata } from '@/app/(dashboard)/dashboard-metadata'
import { DashboardContent } from '@/components/Dashboard/dashboard-shell'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'

import DiagnosticsPage from './diagnostics-page'

export const metadata = dashboardMetadata({
  noindex: true,
  title: 'Connection diagnostics | Dotabod',
})

const Page = async () => {
  await requireDashboardAccess()
  return (
    <DashboardContent>
      <DiagnosticsPage />
    </DashboardContent>
  )
}

export default Page
