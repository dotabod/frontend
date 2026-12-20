import { LoadingOutlined, QuestionCircleOutlined } from '@ant-design/icons'
import { Alert, Steps, Typography } from 'antd'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { useEffect, useEffectEvent, useState } from 'react'

import { useFeatureAccess } from '@/hooks/use-subscription'
import { useTrack } from '@/lib/track'
import { FeatureWrapper } from '@/ui/card'

import CodeBlock from './code-block'
import { startInstallerPoll } from './installer-poll'
import { useLocalPermission } from './use-local-permission'

const { Step } = Steps

const InstallationSteps = ({ currentStep }: { currentStep: number }) => {
  const steps = [
    {
      description: (
        <div>
          <div>Run the script above to connect to the Dotabod installer!</div>
          {currentStep === 0 && (
            <video
              controls
              autoPlay
              muted
              loop
              playsInline
              className='h-auto w-full max-w-3xl rounded-lg'
            >
              <source src='/images/setup/how-to-automated-install.mp4' type='video/mp4' />
              Your browser does not support the video tag.
            </video>
          )}
        </div>
      ),
      title: 'Connection check',
    },
    {
      description: 'Processing the provided token...',
      title: 'Process Token',
    },
    {
      description: 'Running the installer script',
      title: 'Install Dotabod',
    },
  ]

  return (
    <Steps direction='vertical' current={currentStep}>
      {steps.map((step, index) => (
        <Step
          key={step.title}
          title={step.title}
          description={step.description}
          icon={currentStep === index ? <LoadingOutlined /> : undefined}
        />
      ))}
    </Steps>
  )
}

const WindowsInstaller = () => {
  const { hasAccess } = useFeatureAccess('autoInstaller')
  const track = useTrack()
  const router = useRouter()
  const userId = useSession().data?.user?.id ?? ''
  const port = Math.trunc(Number(router.query.port))
  const sanitizedPort = Number.isNaN(port) ? 8089 : Math.min(Math.max(port, 8000), 9000)
  const [currentStep, setCurrentStep] = useState(0)
  const success = currentStep >= 2
  const lnaPermissionState = useLocalPermission('installer')

  const closeOldTab = useEffectEvent(() => {
    void router.replace('/404')
  })
  useEffect(() => {
    const broadcastChannel = new BroadcastChannel('single-instance-check')
    broadcastChannel.addEventListener('message', (event) => {
      if (event.data === 'instance-opened') {
        closeOldTab()
      }
    })
    // BroadcastChannel is scoped to the current origin.
    const broadcast = broadcastChannel.postMessage.bind(broadcastChannel)
    broadcast('instance-opened')
    return () => {
      broadcastChannel.close()
    }
  }, [])

  const report = useEffectEvent(track)
  useEffect(() => {
    let stop: (() => void) | undefined
    if (hasAccess && userId && lnaPermissionState && lnaPermissionState !== 'denied') {
      stop = startInstallerPoll({
        onProgress: (step) => {
          setCurrentStep(step)
          if (step === 3) {
            report('setup/installer_success')
          }
        },
        onReady: () => {
          report('setup/installer_check_success')
        },
        port: sanitizedPort,
        userId,
      })
    }
    return stop
  }, [hasAccess, lnaPermissionState, sanitizedPort, userId])

  return (
    <FeatureWrapper feature='autoInstaller'>
      <div className='mb-4 space-y-2'>
        <p>
          Run this command to install Dota 2&apos;s Game State Integration config. The script is
          short, the source is{' '}
          <Link
            target='_blank'
            href='https://github.com/dotabod/frontend/blob/master/src/lib/private/install.ps1'
          >
            public on GitHub
          </Link>
          , and here&apos;s what it does on your computer:
        </p>
        <ul className='ms-4 list-disc space-y-1 text-sm text-gray-400'>
          <li>Opens a local page in your browser so this account can authenticate the install</li>
          <li>
            Writes one config file into your Dota 2 folder (the file Valve provides for streamer
            integrations)
          </li>
          <li>
            Adds the <Typography.Text code>-gamestateintegration</Typography.Text> launch option to
            Dota 2, then exits
          </li>
        </ul>
      </div>
      <div className='flex flex-row justify-center pt-4'>
        <CodeBlock />
      </div>
      <div className='mb-4'>
        <InstallationSteps currentStep={currentStep} />
      </div>
      {lnaPermissionState === 'denied' && (
        <Alert
          className='mb-4 max-w-2xl'
          message='Browser blocked the installer connection'
          description={
            <span>
              The Dotabod installer runs on your own computer, and your browser needs permission to
              talk to it. Allow local network access in your browser settings and refresh this page,
              or use the manual steps below instead.{' '}
              <Link href='/dashboard/help'>How to fix this</Link>.
            </span>
          }
          type='error'
          showIcon
        />
      )}
      {lnaPermissionState === 'prompt' && !success && (
        <Alert
          className='mb-4 max-w-2xl'
          message="When your browser asks, click 'Allow'"
          description='Your browser needs one-time permission to connect to the installer running on your computer. Without it, the install will silently fail.'
          type='info'
          showIcon
        />
      )}
      {success && (
        <Alert
          className='max-w-2xl'
          message='Config installed. Continue to the next step.'
          type='success'
          showIcon
        />
      )}
      {!success && (
        <p className='mt-4 flex max-w-2xl items-start gap-2 text-sm text-gray-400'>
          <QuestionCircleOutlined className='mt-0.5 shrink-0' />
          <span>
            Script not working? Use{' '}
            <Link
              onClick={() => {
                track('setup/manual_steps')
              }}
              href='/dashboard?step=2&gsiType=manual'
            >
              the manual install
            </Link>{' '}
            instead, or <Link href='/dashboard/help'>tell us what you saw</Link>.
          </span>
        </p>
      )}
    </FeatureWrapper>
  )
}

export default WindowsInstaller
