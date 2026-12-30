import { dashboardMetadata } from '@/app/(dashboard)/dashboard-metadata'
import { DashboardContent } from '@/components/Dashboard/dashboard-shell'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'

import BillingPage from './billing-page'

export const metadata = dashboardMetadata({
  canonicalUrl: 'https://dotabod.com/dashboard/billing',
  description: 'Manage your Dotabod subscription and billing information.',
  noindex: true,
  title: 'Dotabod | Billing',
})

const Page = async () => {
  await requireDashboardAccess()
  return (
    <DashboardContent>
      {/* oxlint-disable-next-line react-doctor/nextjs-no-use-search-params-without-suspense -- That only affects static pages, and the dashboard layout is dynamic. */}
      <BillingPage />
    </DashboardContent>
  )
}

export default Page
