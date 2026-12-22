import { Spin } from 'antd'
import { useSession } from 'next-auth/react'
import Head from 'next/head'
import type { ReactElement } from 'react'
import { useState } from 'react'

import DashboardShell from '@/components/Dashboard/dashboard-shell'
import Header from '@/components/Dashboard/header'
import { useWindowSize } from '@/lib/hooks/use-window-size'

const isMaintenanceMode = process.env.NEXT_PUBLIC_IS_IN_MAINTENANCE_MODE === 'true'

const OverlayPage = () => {
  const { data } = useSession()
  const { width, height } = useWindowSize()
  const [loadedUser, setLoadedUser] = useState<string>()
  const userId = data?.user?.id

  if (isMaintenanceMode) {
    return null
  }

  // At the dashboard's md breakpoint the navigation collapses into a drawer.
  const availableWidth = width - (width >= 768 ? 380 : 48)
  const availableHeight = Math.max(height - 309, 120)
  const scale = Math.max(0, Math.min(availableWidth / 1920, availableHeight / 1080))
  const scaledWidth = 1920 * scale
  const scaledHeight = 1080 * scale

  return (
    <>
      <Head>
        <title>Dotabod | Troubleshooting</title>
      </Head>

      <Header
        subtitle='Take a peek to see if your OBS is showing the correct overlay. Try joining a live match to have this preview show some details.'
        title='Live preview'
      />
      <Spin
        size='large'
        description='Loading overlay...'
        spinning={userId === undefined || loadedUser !== userId}
      >
        <div
          style={{
            height: `${scaledHeight}px`,
            overflow: 'hidden',
            width: `${scaledWidth}px`,
          }}
        >
          {userId !== undefined && (
            // oxlint-disable-next-line react/iframe-missing-sandbox -- This trusted first-party route requires scripts and same-origin access to load settings and connect to the game.
            <iframe
              title='dotabod overlay'
              onLoad={() => {
                setLoadedUser(userId)
              }}
              className='rounded-lg border border-gray-400'
              src={`/overlay/${encodeURIComponent(userId)}`}
              style={{
                height: 1080,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
                width: 1920,
              }}
            />
          )}
        </div>
      </Spin>
    </>
  )
}

OverlayPage.getLayout = function getLayout(page: ReactElement) {
  return <DashboardShell>{page}</DashboardShell>
}

export default OverlayPage
