import { dashboardMetadata } from '@/app/(dashboard)/dashboard-metadata'
import { DashboardContent } from '@/components/Dashboard/dashboard-shell'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'

import AdminPage from './admin-page'

export const metadata = dashboardMetadata({
  canonicalUrl: 'https://dotabod.com/dashboard/admin',
  description: 'Manage scheduled messages for Dotabod users.',
  noindex: true,
  title: 'Admin Panel | Dotabod Dashboard',
})

const Page = async () => {
  await requireDashboardAccess({ requireAdmin: true })
  return (
    <DashboardContent>
      <AdminPage />
    </DashboardContent>
  )
}

export default Page
