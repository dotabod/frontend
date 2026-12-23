import { ReloadOutlined } from '@ant-design/icons'
import { Alert, Button, Form, Input, message, Select, Space, Spin, Tooltip } from 'antd'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { useEffect, useEffectEvent, useState } from 'react'
import { useDebouncedCallback } from 'use-debounce'

import { useFeatureAccess } from '@/hooks/use-subscription'
import { Settings } from '@/lib/default-settings'
import { useBaseUrl } from '@/lib/hooks/use-base-url'
import { useUpdateSetting } from '@/lib/hooks/use-update-setting'
import type { LnaPermissionState } from '@/lib/lna'
import { useTrack } from '@/lib/track'
import { FeatureWrapper } from '@/ui/card'

import { openObs } from './obs-connection'
import type { ObsCredentials, ObsStatus } from './obs-connection'
import { useLocalPermission } from './use-local-permission'

interface ObsConnectFormValues {
  port: number | string
  password: string
}

const MAX_PASSWORD_LENGTH = 45

// The same rules as the form below. The server checks the port's range.
const canSave = ({ password, port }: ObsConnectFormValues) =>
  password.length > 0 && password.length <= MAX_PASSWORD_LENGTH && String(port).length > 0

const DownloadObs = () => (
  <Button
    type='primary'
    href='https://github.com/obsproject/obs-studio/releases/download/30.2.3/OBS-Studio-30.2.3-Windows-Installer.exe'
    target='_blank'
  >
    Download OBS 30.2.3
  </Button>
)

const ErrorAction = ({
  error,
  retry,
}: {
  error: NonNullable<ObsStatus['error']>
  retry: () => void
}) => {
  if (error.code === 'VERSION_TOO_NEW') {
    return <DownloadObs />
  }
  if (error.code === 'VERSION_TOO_OLD') {
    return (
      <Button type='primary' href='https://obsproject.com/download' target='_blank'>
        Update OBS
      </Button>
    )
  }
  return <Button onClick={retry}>Retry</Button>
}

const ObsAlerts = ({
  status,
  permission,
  retry,
}: {
  status: ObsStatus
  permission: LnaPermissionState | null
  retry: () => void
}) => {
  const { connected, error, scenes = [] } = status
  const installed = scenes.filter((scene) => scene.installed)
  return (
    <Space orientation='vertical' size='middle' className='mb-4 max-w-full'>
      {permission === 'denied' && !connected && (
        <Alert
          className='max-w-2xl'
          title='Local network access denied'
          description={
            <span>
              Your browser has denied permission to connect to OBS. Please allow local network
              access in your browser settings and refresh this page.{' '}
              <Link href='/dashboard/help'>Learn more about fixing this issue</Link>.
            </span>
          }
          type='error'
          showIcon
        />
      )}
      {permission === 'prompt' && !connected && (
        <Alert
          className='max-w-2xl'
          title='Browser permission required'
          description={
            <span>
              Chrome will ask for permission to connect to OBS on your computer when you attempt to
              connect. Please click &quot;Allow&quot; when prompted.
            </span>
          }
          type='info'
          showIcon
        />
      )}
      {!error && installed.length > 0 && (
        <Alert
          title='Overlay setup complete'
          type='success'
          description={`Added the Dotabod overlay on scene(s): ${installed.map((scene) => scene.sceneName).join(', ')}`}
          showIcon
          action={
            <Link href='/dashboard?step=4'>
              <Button>Go to step 4</Button>
            </Link>
          }
        />
      )}
      {!error && connected && installed.length === 0 && (
        <Alert title='Connected to OBS, now select your scenes below' type='info' showIcon />
      )}

      {error && (
        <Alert
          title={`${error.message}${error.code === 'VERSION_TOO_NEW' ? '' : '. Make sure OBS is running and the WebSocket server is enabled. Press OK after enabling the server.'}`}
          type={error.actionable ? 'error' : 'warning'}
          showIcon
          action={
            <div className='space-x-4'>
              <ErrorAction error={error} retry={retry} />
            </div>
          }
        />
      )}

      {/* Show version recommendation alert if no errors or if error is non-actionable */}
      {error?.actionable !== true && (
        <Alert
          className='max-sm:flex-wrap max-sm:gap-y-3 max-sm:[&_.ant-alert-content]:min-w-36'
          title='OBS v30.2.3 is recommended. Versions below 30.2.3 or 31.0 and above are not supported.'
          type='warning'
          showIcon
          action={<DownloadObs />}
        />
      )}

      {error?.code === 'VERSION_TOO_NEW' && (
        <Alert
          title='Some users experience completely blank overlays in OBS v31+ due to Chromium changes. If your overlay appears correctly, you can continue using your current version. Otherwise, download v30.2.3 and run the installer to downgrade - no need to uninstall first.'
          type='info'
          showIcon
        />
      )}
    </Space>
  )
}

const ScenePicker = ({ status }: { status: ObsStatus }) => {
  const [selectedScenes, setSelectedScenes] = useState<string[]>([])
  const track = useTrack()
  const { scenes = [], busy = false, install, refresh } = status
  const selected = new Set(selectedScenes)
  const available = scenes.flatMap(({ installed, sceneUuid }) =>
    !installed && selected.has(sceneUuid) ? [sceneUuid] : [],
  )
  return (
    <Form.Item
      label={
        <Space>
          <span>Choose the scene where Dota 2 is captured</span>
          <Tooltip title='Refresh scenes'>
            <Button
              disabled={busy}
              icon={<ReloadOutlined />}
              onClick={refresh}
              type='default'
              className='rounded-full!'
              title='Refresh scenes'
              size='small'
            />
          </Tooltip>
        </Space>
      }
    >
      <div className='flex flex-row flex-wrap items-center gap-4'>
        <Select
          className='notranslate max-w-sm'
          disabled={busy}
          mode='multiple'
          defaultOpen
          placeholder='Select scene(s)'
          value={selectedScenes}
          onChange={(value) => {
            track('obs/select_scene', { scene: value.join(', ') })
            setSelectedScenes(value)
          }}
          options={scenes.map((scene) => ({
            disabled: scene.installed,
            label: (
              <span translate='no' className='notranslate'>
                {scene.sceneName}
              </span>
            ),
            value: scene.sceneUuid,
          }))}
        />
        <Button
          type='primary'
          onClick={() => {
            install?.(available)
          }}
          disabled={busy || available.length === 0}
        >
          Submit
        </Button>
      </div>
    </Form.Item>
  )
}

interface SetupProps {
  initial: ObsCredentials
  save: (credentials: ObsCredentials) => void
  overlayUrl: string
  hasAccess: boolean
}

const ObsForm = ({ initial, save, overlayUrl, hasAccess }: SetupProps) => {
  const [form] = Form.useForm<ObsConnectFormValues>()
  const [credentials, setCredentials] = useState(initial)
  const [status, setStatus] = useState<ObsStatus>({ connected: false })
  const permission = useLocalPermission('obs')
  const track = useTrack()
  const reportAnalytics = useEffectEvent(track)
  useEffect(() => {
    let close: (() => void) | undefined
    const allowed = hasAccess && permission !== null && permission !== 'denied'
    if (allowed && credentials.password && overlayUrl) {
      close = openObs({
        credentials,
        overlayUrl,
        report: setStatus,
        track: (event, properties) => {
          reportAnalytics(event, properties)
        },
      })
    }
    return close
  }, [credentials, hasAccess, overlayUrl, permission])

  const connect = (next: ObsCredentials) => {
    setStatus({ connected: false })
    setCredentials(next)
  }
  const handleFormSubmit = (values: ObsConnectFormValues) => {
    if (!hasAccess) {
      message.error('Pro subscription required for this feature')
      return
    }
    const next = { password: values.password, port: Number(values.port) }
    connect(next)
    save(next)
    track('obs/connect', { port: next.port })
  }
  // Takes the values from the edit, because the form can't be read once it is gone.
  const saveAfterTyping = useDebouncedCallback(
    (values: ObsConnectFormValues) => {
      if (canSave(values)) {
        handleFormSubmit(values)
      }
    },
    600,
    { flushOnExit: true },
  )
  const { connected, error, scenes = [] } = status
  const submit = () => {
    saveAfterTyping.cancel()
    form.submit()
  }
  return (
    <Form
      initialValues={credentials}
      form={form}
      onFinish={handleFormSubmit}
      onValuesChange={(_change, values: ObsConnectFormValues) => {
        saveAfterTyping(values)
      }}
      layout='vertical'
      style={{ margin: '0 auto', maxWidth: 600 }}
      className='space-y-2'
    >
      <ObsAlerts
        status={status}
        permission={permission}
        retry={() => {
          connect({ ...credentials })
        }}
      />
      {!connected && (
        <Space size='middle' wrap className='w-full'>
          <Form.Item
            name='password'
            className='flex-1'
            label='OBS WebSocket Password'
            rules={[
              {
                message: 'Please enter the OBS WebSocket password!',
                required: true,
              },
              {
                max: MAX_PASSWORD_LENGTH,
                message: 'Password is too long',
              },
            ]}
          >
            <Input
              autoComplete='new-password'
              placeholder='Enter the OBS WebSocket password'
              onPressEnter={submit}
            />
          </Form.Item>

          <Form.Item
            name='port'
            label='Port'
            rules={[
              {
                message: 'Please enter the OBS WebSocket port!',
                required: true,
              },
            ]}
          >
            <Input
              autoComplete='off'
              placeholder='4455'
              type='number'
              min={1}
              max={65_535}
              onPressEnter={submit}
            />
          </Form.Item>
        </Space>
      )}

      {error?.actionable !== true && connected && scenes.length > 1 && (
        <ScenePicker status={status} />
      )}
      {!connected && (
        <div className='space-y-4'>
          <div className='flex flex-col items-center space-y-2'>
            <div>
              In OBS, go to Tools → Websocket Server → Enable → Apply → Show connect info → Copy
              password. Make sure you press Apply or OK at the end to enable the server.
            </div>
            <video
              className='rounded-lg'
              width='924'
              height='720'
              controls
              playsInline
              autoPlay
              muted
              loop
            >
              <source src='/images/setup/how-to-obs-websocket.mp4' type='video/mp4' />
              Your browser does not support the video tag.
            </video>
          </div>
        </div>
      )}
    </Form>
  )
}

export const ObsSetup = () => {
  const userId = useSession().data?.user?.id ?? ''
  const overlayUrl = useBaseUrl(`overlay/${userId}`)
  const { hasAccess } = useFeatureAccess('autoOBS')
  const port = useUpdateSetting<number>(Settings.obsServerPort)
  const password = useUpdateSetting<string>(Settings.obsServerPassword)

  return (
    <FeatureWrapper feature='autoOBS'>
      {port.loading || password.loading ? (
        <Spin />
      ) : (
        <ObsForm
          key={`${userId}-${hasAccess}`}
          initial={{ password: password.data, port: port.data }}
          overlayUrl={userId ? overlayUrl : ''}
          hasAccess={hasAccess}
          save={(next) => {
            if (next.port !== port.data) {
              port.updateSetting(next.port)
            }
            if (next.password !== password.data) {
              password.updateSetting(next.password)
            }
          }}
        />
      )}
    </FeatureWrapper>
  )
}
