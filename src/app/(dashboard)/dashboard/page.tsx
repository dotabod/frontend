import { dashboardMetadata } from '@/app/(dashboard)/dashboard-metadata'
import { DashboardContent } from '@/components/Dashboard/dashboard-shell'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'

import SetupPage from './setup-page'

export const metadata = dashboardMetadata({
  canonicalUrl: 'https://dotabod.com/dashboard',
  description:
    'Manage your Dotabod settings and features to enhance your Dota 2 streaming experience.',
  noindex: true,
  title: 'Dotabod | Setup',
})

const Page = async () => {
  await requireDashboardAccess()
  return (
    <DashboardContent>
      {/* oxlint-disable-next-line react-doctor/nextjs-no-use-search-params-without-suspense -- The layout is force-dynamic, so nothing is prerendered. */}
      <SetupPage />
    </DashboardContent>
  )
}

export default Page
