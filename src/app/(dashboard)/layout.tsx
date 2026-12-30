import type { ReactNode } from 'react'

import { AppProviders } from '@/components/app-providers'
import DashboardShell from '@/components/Dashboard/dashboard-shell'
import { FlushPageData } from '@/components/Dashboard/flush-page-data'
import { SettingsFromPage } from '@/components/Dashboard/settings-from-page'
import { dashboardSession } from '@/lib/server/dashboard-access'
import { pageDashboardSettings } from '@/lib/server/dashboard-settings'

// Every page here depends on who is signed in.
export const dynamic = 'force-dynamic'

const DashboardLayout = async ({ children }: { children: ReactNode }) => {
  const session = await dashboardSession()
  // Not awaited, so the query doesn't hold back the first byte.
  const settings = session ? pageDashboardSettings(session) : undefined
  return (
    <>
      <SettingsFromPage settings={settings} />
      <AppProviders session={session}>
        <DashboardShell>{children}</DashboardShell>
      </AppProviders>
      {session && <FlushPageData />}
    </>
  )
}

export default DashboardLayout
