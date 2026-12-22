import { Alert, Button, Card, Tag } from 'antd'
import { Activity, CircleCheck, CircleX, LoaderCircle } from 'lucide-react'
import { useSession } from 'next-auth/react'
import type { ReactElement } from 'react'
import { useEffect, useState } from 'react'
import useSWR from 'swr'

import DashboardShell from '@/components/Dashboard/dashboard-shell'
import { startBrowserProbe } from '@/components/Dashboard/start-browser-probe'
import { diagnoseSetup } from '@/lib/diagnostics/diagnose-setup'
import type { BrowserProbeStatus } from '@/lib/diagnostics/diagnose-setup'
import { fetcher } from '@/lib/fetcher'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'

interface DiagnosticStatus {
  gsiLastSeenAt: string | null
  overlayPageLastSeenAt: string | null
  overlaySocketLastSeenAt: string | null
}

const diagnosisCopy = {
  browser_blocked: {
    description:
      'This browser could not establish a stable connection to gsi.dotabod.com. Try zapret or system-wide Cloudflare WARP, then run the test again.',
    message: 'Your network appears to block Dotabod’s live server',
  },
  checking: {
    description: 'Testing the same live connection used by the overlay.',
    message: 'Checking',
  },
  gsi_missing: {
    description:
      'OBS is connected, but Dota has not sent game-state data. Start Dota and enter a hero demo. If it remains missing, reinstall the GSI config.',
    message: 'Waiting for Dota game data',
  },
  gsi_stale: {
    description:
      'Dota sent data before, but nothing arrived recently. Open Dota or test in hero demo.',
    message: 'Dota game data is stale',
  },
  healthy: {
    description: 'OBS and Dota have both reached Dotabod recently.',
    message: 'Your live setup is connected',
  },
  obs_page_missing: {
    description:
      'This browser can reach Dotabod, but the OBS browser source has not checked in recently. A browser-only VPN does not cover OBS. Open OBS and refresh the source; if needed, use zapret or system-wide WARP.',
    message: 'OBS has not loaded the overlay',
  },
  obs_socket_missing: {
    description:
      'OBS loaded the page but could not connect to gsi.dotabod.com. Use zapret or system-wide Cloudflare WARP; browser VPN extensions do not affect OBS.',
    message: 'OBS cannot reach the live server',
  },
} as const

const seenDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' })
const formatSeen = (value: string | null) =>
  // oxlint-disable-next-line react-doctor/no-locale-format-in-render -- Timestamps arrive from SWR after hydration; the server always renders Never.
  value === null ? 'Never' : seenDate.format(new Date(value))
const statusLabels = {
  failed: 'Blocked',
  idle: 'Checking',
  passed: 'Connected',
  running: 'Checking',
}
const statusIcon = (pending: boolean, failed: boolean) => {
  if (pending) {
    return { Icon: LoaderCircle, className: 'animate-spin text-blue-400', color: 'blue' }
  }
  if (failed) {
    return { Icon: CircleX, className: 'text-red-400', color: 'red' }
  }
  return { Icon: CircleCheck, className: 'text-green-400', color: 'green' }
}

const DiagnosticChecks = ({ token, endpoint }: { token: string; endpoint: string }) => {
  const [result, setResult] = useState<BrowserProbeStatus>('running')
  const { data, mutate } = useSWR<DiagnosticStatus>('/api/diagnostics/status', fetcher, {
    refreshInterval: 10_000,
  })

  useEffect(() => {
    let stop: (() => void) | undefined
    if (token && endpoint && result === 'running') {
      stop = startBrowserProbe({
        endpoint,
        onComplete: (status) => {
          setResult(status)
          if (status === 'passed') {
            void mutate()
          }
        },
        token,
      })
    }
    return stop
  }, [endpoint, mutate, result, token])

  const browserProbe = token && endpoint ? result : 'idle'
  const {
    gsiLastSeenAt = null,
    overlayPageLastSeenAt = null,
    overlaySocketLastSeenAt = null,
  } = data ?? {}
  const diagnosis = diagnoseSetup({
    browserProbe,
    gsiLastSeenAt,
    overlayPageLastSeenAt,
    overlaySocketLastSeenAt,
  })
  const copy = diagnosisCopy[diagnosis.code]
  const rows = [
    {
      label: 'This browser → live server',
      status: statusLabels[browserProbe],
      value: null,
    },
    {
      label: 'OBS overlay page',
      status: overlayPageLastSeenAt === null ? 'Not seen' : 'Reached',
      value: overlayPageLastSeenAt,
    },
    {
      label: 'OBS live connection',
      status: overlaySocketLastSeenAt === null ? 'Not seen' : 'Connected before',
      value: overlaySocketLastSeenAt,
    },
    {
      label: 'Dota game-state data',
      status: gsiLastSeenAt === null ? 'Not seen' : 'Received before',
      value: gsiLastSeenAt,
    },
  ]

  return (
    <div className='max-w-4xl space-y-5'>
      <div>
        <h1 className='mb-2 flex items-center gap-3 text-2xl font-semibold'>
          <Activity /> Connection diagnostics
        </h1>
        <p className='text-gray-400'>
          See whether this browser, OBS, and Dota can reach the services they need.
        </p>
      </div>
      <Alert
        showIcon
        type={diagnosis.severity}
        message={copy.message}
        description={copy.description}
      />
      <Card
        title='Live checks'
        extra={
          <Button
            loading={browserProbe === 'running'}
            onClick={() => {
              setResult('running')
            }}
          >
            Run again
          </Button>
        }
      >
        <div className='divide-y divide-white/10'>
          {rows.map((row, index) => {
            const pending = index === 0 && (browserProbe === 'idle' || browserProbe === 'running')
            const failed = index === 0 ? browserProbe === 'failed' : row.value === null
            const { Icon, className, color } = statusIcon(pending, failed)
            return (
              <div className='grid grid-cols-[1fr_auto] items-center gap-3 py-4' key={row.label}>
                <div className='flex items-center gap-3'>
                  <Icon className={className} size={20} />
                  <span>{row.label}</span>
                </div>
                <div className='shrink-0 text-end'>
                  <Tag className='m-0!' color={color}>
                    {row.status}
                  </Tag>
                  {index > 0 && (
                    <div className='mt-1 text-xs text-gray-400'>{formatSeen(row.value)}</div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </Card>
      <Alert
        type='info'
        message='Browser VPNs do not cover OBS or Dota'
        description='If this browser passes while OBS or Dota remains missing, use a system-wide connection. zapret can target Dotabod without routing your Dota match through a VPN; Cloudflare WARP is simpler but may affect game latency.'
      />
    </div>
  )
}

const DiagnosticsPage = () => {
  const token = useSession().data?.user?.id ?? ''
  const endpoint = process.env.NEXT_PUBLIC_GSI_WEBSOCKET_URL ?? ''
  return <DiagnosticChecks key={token} token={token} endpoint={endpoint} />
}

DiagnosticsPage.getLayout = function getLayout(page: ReactElement) {
  return (
    <DashboardShell seo={{ noindex: true, title: 'Connection diagnostics | Dotabod' }}>
      {page}
    </DashboardShell>
  )
}

export const getServerSideProps = requireDashboardAccess()
export default DiagnosticsPage
