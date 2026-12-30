import { dashboardMetadata } from '@/app/(dashboard)/dashboard-metadata'
import { DashboardContent } from '@/components/Dashboard/dashboard-shell'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'

import NotablePlayersPage from './notable-players-page'

export const metadata = dashboardMetadata({
  canonicalUrl: 'https://dotabod.com/dashboard/notable-players',
  description: 'Manage notable players for your Dota 2 streams.',
  noindex: true,
  title: 'Dotabod | Notable players',
})

const Page = async () => {
  await requireDashboardAccess()
  return (
    <DashboardContent>
      <NotablePlayersPage />
    </DashboardContent>
  )
}

export default Page
