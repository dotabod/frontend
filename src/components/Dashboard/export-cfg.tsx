import { AppleOutlined, LinuxOutlined, WindowsOutlined } from '@ant-design/icons'
import { Alert, Button, Tabs } from 'antd'
import { useRouter } from 'next/router'
import type { NextRouter } from 'next/router'
import { useEffect, useState } from 'react'

import UnixInstaller from '@/components/Dashboard/unix-installer'
import { useTrack } from '@/lib/track'
import { Card } from '@/ui/card'

import WindowsInstaller from './windows-installer'

const setInstallType = async (router: NextRouter, gsiType: 'windows' | 'manual') =>
  await router.replace(
    { pathname: router.pathname, query: { ...router.query, gsiType } },
    undefined,
    {
      shallow: true,
    },
  )

const InstallPage = () => {
  const track = useTrack()
  const router = useRouter()
  const { gsiType } = router.query
  const activeKey = gsiType === 'manual' ? 'manual' : 'windows'
  const [autoRoutedToManual, setAutoRoutedToManual] = useState(false)

  // oxlint-disable-next-line react-doctor/no-set-state-after-await-in-effect -- The redirect runs once; the flag only ever turns on.
  useEffect(() => {
    if (!router.isReady || gsiType !== undefined) {
      return
    }

    const routeToInstaller = async () => {
      const manual = !/windows/iu.test(navigator.userAgent)
      const changed = await setInstallType(router, manual ? 'manual' : 'windows')
      if (changed && manual) {
        setAutoRoutedToManual(true)
      }
    }
    void routeToInstaller()
  }, [gsiType, router])

  return (
    <Card>
      {autoRoutedToManual && activeKey === 'manual' && (
        <Alert
          type='info'
          showIcon
          className='mb-4 max-w-2xl'
          message='Showing manual install for your operating system'
          description={
            <span>
              The Automatic installer is Windows only. If you play Dota 2 on Windows,{' '}
              <Button
                type='link'
                onClick={() => {
                  void setInstallType(router, 'windows')
                }}
                className='h-auto! p-0! align-baseline!'
              >
                use Automatic
              </Button>{' '}
              for a one-line install. Both options are free.
            </span>
          }
        />
      )}
      <Tabs
        onTabClick={(key) => {
          track('install_type/click', { label: key })
        }}
        destroyOnHidden
        activeKey={activeKey}
        onChange={(key) => {
          if (key === 'windows' || key === 'manual') {
            void setInstallType(router, key)
          }
        }}
        items={[
          {
            children: <WindowsInstaller />,
            icon: <WindowsOutlined />,
            key: 'windows',
            label: (
              <span>
                Automatic <span className='sr-only @2xl:not-sr-only'>(Windows)</span>
              </span>
            ),
          },
          {
            children: <UnixInstaller />,
            icon: (
              <>
                <AppleOutlined />
                <LinuxOutlined />
              </>
            ),
            key: 'manual',
            label: (
              <span>
                Manual{' '}
                <span className='sr-only @2xl:not-sr-only'>(Mac, Linux, or Windows fallback)</span>
              </span>
            ),
          },
        ]}
      />
    </Card>
  )
}
export default InstallPage
