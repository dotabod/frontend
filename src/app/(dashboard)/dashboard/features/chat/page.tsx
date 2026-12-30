import { dashboardMetadata } from '@/app/(dashboard)/dashboard-metadata'
import { DashboardContent } from '@/components/Dashboard/dashboard-shell'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'

import ChatPage from './chat-page'

export const metadata = dashboardMetadata({ title: 'Dotabod | Chat features' })

const Page = async () => {
  await requireDashboardAccess()
  return (
    <DashboardContent>
      <ChatPage />
    </DashboardContent>
  )
}

export default Page
