import { dashboardMetadata } from '@/app/(dashboard)/dashboard-metadata'
import { DashboardContent } from '@/components/Dashboard/dashboard-shell'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'

import TestGiftPage from './test-gift-page'

export const metadata = dashboardMetadata({
  canonicalUrl: 'https://dotabod.com/dashboard/admin/test-gift',
  description: 'Test gift notification for Dotabod',
  noindex: true,
  title: 'Test Gift Notification | Dotabod',
})

const Page = async () => {
  await requireDashboardAccess({ requireAdmin: true })
  return (
    <DashboardContent>
      <TestGiftPage />
    </DashboardContent>
  )
}

export default Page
