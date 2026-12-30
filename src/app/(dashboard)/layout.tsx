import type { ReactNode } from 'react'

import { AppProviders } from '@/components/app-providers'
import DashboardShell from '@/components/Dashboard/dashboard-shell'
import { dashboardSession } from '@/lib/server/dashboard-access'

// Every page here depends on who is signed in.
export const dynamic = 'force-dynamic'

const DashboardLayout = async ({ children }: { children: ReactNode }) => (
  <AppProviders session={await dashboardSession()}>
    <DashboardShell>{children}</DashboardShell>
  </AppProviders>
)

export default DashboardLayout
