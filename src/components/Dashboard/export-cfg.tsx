'use client'

import { AppleOutlined, LinuxOutlined, WindowsOutlined } from '@ant-design/icons'
import { Alert, Button, Tabs } from 'antd'
import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'

import UnixInstaller from '@/components/Dashboard/unix-installer'
import { replaceQuery } from '@/lib/replace-query'
import { useTrack } from '@/lib/track'
import { Card } from '@/ui/card'

import WindowsInstaller from './windows-installer'

const InstallPage = () => {
  const track = useTrack()
  const gsiType = useSearchParams().get('gsiType')
  const activeKey = gsiType === 'manual' ? 'manual' : 'windows'
  const [autoRoutedToManual, setAutoRoutedToManual] = useState(false)

  useEffect(() => {
    if (gsiType !== null) {
      return
    }
    const manual = !/windows/iu.test(navigator.userAgent)
    replaceQuery({ gsiType: manual ? 'manual' : 'windows' })
    if (manual) {
      // oxlint-disable-next-line react/set-state-in-effect -- The redirect runs once; the flag only ever turns on.
      setAutoRoutedToManual(true)
    }
  }, [gsiType])

  return (
    <Card>
      {autoRoutedToManual && activeKey === 'manual' && (
        <Alert
          type='info'
          showIcon
          className='mb-4 max-w-2xl'
          title='Showing manual install for your operating system'
          description={
            <span>
              The Automatic installer is Windows only. If you play Dota 2 on Windows,{' '}
              <Button
                type='link'
                onClick={() => {
                  replaceQuery({ gsiType: 'windows' })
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
            replaceQuery({ gsiType: key })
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
