import { dashboardMetadata } from '@/app/(dashboard)/dashboard-metadata'
import { DashboardContent } from '@/components/Dashboard/dashboard-shell'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'

import CommandsPage from './commands-page'

export const metadata = dashboardMetadata({
  canonicalUrl: 'https://dotabod.com/dashboard/commands',
  description: 'Manage your Dotabod chat commands for your Dota 2 stream.',
  noindex: true,
  title: 'Dotabod | Commands',
})

const Page = async () => {
  await requireDashboardAccess()
  return (
    <DashboardContent>
      <CommandsPage />
    </DashboardContent>
  )
}

export default Page
