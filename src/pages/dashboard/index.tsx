import { App, Button } from 'antd'
import confetti from 'canvas-confetti'
import { ArrowLeft, ArrowRight, Bitcoin, Check } from 'lucide-react'
import { useSession } from 'next-auth/react'
import Head from 'next/head'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { ReactElement } from 'react'
import useSWR from 'swr'

import ChatBot from '@/components/Dashboard/chat-bot'
import ConnectSteam from '@/components/Dashboard/connect-steam'
import DashboardShell from '@/components/Dashboard/dashboard-shell'
import ExportCFG from '@/components/Dashboard/export-cfg'
import OBSOverlay from '@/components/Dashboard/obs-overlay'
import { fetcher } from '@/lib/fetcher'
import { useSetupModStatus } from '@/lib/hooks/use-setup-mod-status'
import { useSteamLinkedAccount } from '@/lib/hooks/use-steam-linked-account'
import { SETTINGS_SWR_OPTIONS } from '@/lib/hooks/use-update-setting'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'
import { SETUP_SIGNAL_KEYS } from '@/lib/setup-signal-keys'
import { useTrack } from '@/lib/track'
import { GRACE_PERIOD_END, isInGracePeriod } from '@/utils/subscription'

// Custom crypto confetti function
const triggerCryptoConfetti = () => {
  const end = Date.now() + 3 * 1000
  // Crypto-themed colors - purples and golds
  const colors = ['#8b5cf6', '#a78bfa', '#f59e0b', '#fbbf24']

  const frame = () => {
    if (Date.now() > end) {
      return
    }

    // More particles for crypto
    void confetti({
      angle: 60,
      colors,
      origin: { x: 0, y: 0.5 },
      particleCount: 6,
      scalar: 1.2,
      shapes: ['circle', 'square'],
      spread: 70,
      startVelocity: 75,
    })
    void confetti({
      angle: 120,
      colors,
      origin: { x: 1, y: 0.5 },
      particleCount: 6,
      scalar: 1.2,
      shapes: ['circle', 'square'],
      spread: 70,
      startVelocity: 75,
    })

    // Add some "bitcoin" shaped confetti (smaller circles) in gold
    void confetti({
      angle: 90,
      colors: ['#f59e0b', '#fbbf24'],
      origin: { x: 0.5, y: 0.5 },
      particleCount: 4,
      scalar: 0.7,
      shapes: ['circle'],
      spread: 360,
      startVelocity: 40,
    })

    requestAnimationFrame(frame)
  }

  frame()
}

const CryptoSuccessContent = ({
  message,
  description,
}: {
  message: string
  description: string
}) => (
  <div className='crypto-success-notification animate-glow'>
    <div className='flex items-center'>
      <Bitcoin className='animate-spin-slow me-2 text-amber-400' size={24} />
      <div className='crypto-gradient-text text-lg font-bold'>{message}</div>
    </div>
    <div className='mt-2 ps-8'>{description}</div>
    <div className='crypto-active-bg pointer-events-none absolute start-0 top-0 h-full w-full' />
  </div>
)

interface SettingsPayload {
  stream_online?: boolean
  settings?: { key: string }[]
}

const SetupProgress = ({ steps }: { steps: { title: string; verified: boolean }[] }) => {
  const verifiedCount = steps.filter((step) => step.verified).length
  return (
    <div className='mb-5 flex flex-wrap items-center justify-between gap-3'>
      <h1 className='m-0! text-2xl leading-tight font-bold! tracking-[-0.04em] text-gray-100 sm:text-3xl'>
        Stream setup
      </h1>
      <output className='flex! shrink-0 items-center gap-3 text-xs font-medium text-gray-300 tabular-nums sm:text-sm'>
        <span className='hidden gap-1 @sm:flex' aria-hidden>
          {steps.map(({ title }, index) => (
            <span
              key={title}
              className={`h-1.5 w-6 rounded-full ${index < verifiedCount ? 'bg-emerald-400' : 'bg-gray-700'}`}
            />
          ))}
        </span>
        {verifiedCount} of {steps.length} verified
      </output>
    </div>
  )
}

const SetupPage = () => {
  const session = useSession()
  const { notification } = App.useApp()
  const track = useTrack()
  const { data: steamStatus } = useSteamLinkedAccount()
  const steamLinked = Boolean(steamStatus?.linked)
  const { data: modStatus } = useSetupModStatus()
  const modVerified = Boolean(modStatus?.modded)

  // Folded into /api/settings to save one Vercel invocation per poll. The backend writes
  // These rows on first GSI packet / first overlay socket; we only need their existence.
  const { data } = useSWR<SettingsPayload>('/api/settings', fetcher, {
    ...SETTINGS_SWR_OPTIONS,
    refreshInterval: (latest) => {
      const keys = latest?.settings
      const gsi = keys?.some((s) => s.key === SETUP_SIGNAL_KEYS.gsi)
      const overlay = keys?.some((s) => s.key === SETUP_SIGNAL_KEYS.overlay)
      return gsi && overlay ? 0 : 10_000
    },
  })
  const isLive = Boolean(data?.stream_online)
  const settingKeySet = useMemo(
    () => new Set(data?.settings?.map((s) => s.key) ?? []),
    [data?.settings],
  )
  const gsiVerified = settingKeySet.has(SETUP_SIGNAL_KEYS.gsi)
  const overlayVerified = settingKeySet.has(SETUP_SIGNAL_KEYS.overlay)

  const steps = [
    { content: <ChatBot />, task: 'Set up chat', title: 'Twitch', verified: modVerified },
    { content: <ExportCFG />, task: 'Share game data', title: 'Dota 2', verified: gsiVerified },
    { content: <OBSOverlay />, task: 'Add the overlay', title: 'OBS', verified: overlayVerified },
    {
      content: <ConnectSteam isLive={isLive} />,
      task: data?.stream_online === false && !steamLinked ? 'Go live to link' : 'Link your account',
      title: 'Steam',
      verified: steamLinked,
    },
  ]
  const navigation = useRef<HTMLElement>(null)
  const router = useRouter()
  const maxStepIndex = steps.length - 1
  const parsedStep = Math.trunc(Number(router.query.step))
  const active =
    !Number.isNaN(parsedStep) && parsedStep > 0 ? Math.min(parsedStep - 1, maxStepIndex) : 0
  const didJustPay = router.query.paid === 'true'
  // Check if payment was made with crypto
  const paidWithCrypto = router.query.crypto === 'true'
  // IsTrial comes from the checkout API's success URL: ?trial=${isRecurring && trialDays > 0}
  // It will be true for recurring subscriptions with a trial period (grace period or standard 14-day trial)
  // It will be false for lifetime purchases or subscriptions with no trial (like when a user already has a gift sub)
  const isTrial = router.query.trial === 'true'

  // Get trial days directly from URL query params if available, otherwise calculate
  const trialDays = (() => {
    // If trial days are provided in the URL (from checkout success redirect), use that
    const trialDaysFromUrl = router.query.trialDays
      ? Math.trunc(Number(router.query.trialDays))
      : null
    if (trialDaysFromUrl !== null && !Number.isNaN(trialDaysFromUrl)) {
      return trialDaysFromUrl
    }

    // Otherwise calculate based on grace period
    if (isInGracePeriod()) {
      return Math.ceil((GRACE_PERIOD_END.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    }

    // Default to standard 14 days trial
    return 14
  })()

  // Get gift information from URL query params
  const hasGiftSubs = router.query.hasGifts === 'true'
  const giftCount = router.query.giftCount ? Math.trunc(Number(router.query.giftCount)) : 0

  const updateStepInUrl = (newActiveStep: number) => {
    const nav = navigation.current
    nav?.querySelectorAll('button')[newActiveStep]?.focus({ preventScroll: true })
    nav?.scrollIntoView?.({ block: 'nearest' })
    // Update the URL without adding a new history entry
    void router.replace(
      {
        pathname: router.pathname,
        // +1 to make it 1-indexed for the URL
        query: { ...router.query, step: newActiveStep + 1 },
      },
      undefined,
      { shallow: true },
      // `shallow: true` to not trigger data fetching methods again
    )
  }

  const nextStep = () => {
    const next = active < maxStepIndex ? active + 1 : active
    updateStepInUrl(next)
    track('setup/next_step', { from: active, to: next })
  }

  const prevStep = () => {
    const prev = active > 0 ? active - 1 : active
    updateStepInUrl(prev)
    track('setup/prev_step', { from: active, to: prev })
  }

  // Standard confetti animation
  const triggerConfetti = useCallback(() => {
    const end = Date.now() + 2 * 1000
    const colors = ['#a786ff', '#fd8bbc', '#eca184', '#f8deb1']

    const frame = () => {
      if (Date.now() > end) {
        return
      }

      void confetti({
        angle: 60,
        colors,
        origin: { x: 0, y: 0.5 },
        particleCount: 3,
        spread: 55,
        startVelocity: 60,
      })
      void confetti({
        angle: 120,
        colors,
        origin: { x: 1, y: 0.5 },
        particleCount: 3,
        spread: 55,
        startVelocity: 60,
      })

      requestAnimationFrame(frame)
    }

    frame()
  }, [])

  useEffect(() => {
    if (didJustPay) {
      if (paidWithCrypto) {
        triggerCryptoConfetti()
      } else {
        triggerConfetti()
      }

      // Create a more descriptive message based on the subscription type
      let description = ''
      if (isTrial) {
        if (hasGiftSubs && trialDays > 14) {
          // Case: User has gift subscriptions and is now self-subscribing
          description = `Your subscription is active! You won't be charged until your gift subscription${giftCount > 1 ? 's' : ''} ${giftCount > 1 ? 'expire' : 'expires'} in ${trialDays} days.`
        } else {
          // Standard trial case
          description = `Your ${trialDays > 0 ? `${trialDays}-day trial` : 'subscription'} with full access to all features begins now.`
        }
      } else {
        // Lifetime or no trial case
        description = 'Thanks for supporting Dotabod! All premium features are now unlocked.'
      }

      // Special notification styling for crypto payments
      if (paidWithCrypto) {
        notification.open({
          className: 'crypto-notification',
          description: (
            <CryptoSuccessContent
              message='Dotabod Pro Unlocked with Crypto'
              description={description}
            />
          ),
          duration: 55,
          key: 'paid',
          message: '',
        })

        // Add body class for temporary crypto theme
        document.body.classList.add('crypto-payment-success')
        setTimeout(() => {
          document.body.classList.remove('crypto-payment-success')
          // Remove after 1 minute
        }, 60_000)
      } else {
        notification.success({
          description,
          duration: 55,
          key: 'paid',
          message: 'Dotabod Pro Unlocked',
        })
      }

      // Clear the query params but preserve the step
      const { step } = router.query
      void router.replace(
        {
          pathname: router.pathname,
          query: step ? { step } : {},
        },
        undefined,
        { shallow: true },
      )
    }
  }, [
    didJustPay,
    isTrial,
    notification,
    router,
    trialDays,
    triggerConfetti,
    hasGiftSubs,
    giftCount,
    paidWithCrypto,
  ])

  if (session?.data?.user?.isImpersonating) {
    return null
  }

  const next = steps[active + 1]

  return (
    <>
      <Head>
        <title>Dotabod | Setup</title>
      </Head>
      <nav ref={navigation} aria-label='Setup steps' className='@container scroll-mt-6'>
        <SetupProgress steps={steps} />
        <ol className='m-0! grid list-none grid-cols-2 gap-1 rounded-2xl border border-white/10 bg-gray-900 p-1.5 @2xl:grid-cols-4'>
          {steps.map(({ title, task, verified }, index) => (
            <li key={title}>
              <button
                type='button'
                aria-current={active === index ? 'step' : undefined}
                onClick={() => {
                  updateStepInUrl(index)
                  track('setup/change_step', { step: index })
                }}
                className={`group flex h-full w-full cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-300 @2xl:gap-3 @2xl:p-4 ${
                  active === index
                    ? 'border-purple-400/40 bg-purple-500/15 text-purple-200'
                    : 'border-transparent text-gray-200 hover:bg-white/5'
                }`}
              >
                <span
                  className={`grid size-7 shrink-0 place-items-center rounded-full text-sm font-semibold @2xl:size-8 ${
                    verified
                      ? 'bg-emerald-400/15 text-emerald-300'
                      : 'bg-gray-800 text-gray-300 ring-1 ring-white/10 group-aria-[current=step]:bg-purple-700 group-aria-[current=step]:text-white'
                  }`}
                >
                  {verified ? (
                    <>
                      <Check aria-hidden size={16} strokeWidth={3} />
                      <span className='sr-only'>Verified</span>
                    </>
                  ) : (
                    <span aria-hidden>{index + 1}</span>
                  )}
                </span>
                <span>
                  <span className='block text-sm leading-5 font-semibold @2xl:text-base'>
                    {title}
                  </span>
                  <span className='mt-0.5 hidden text-xs text-gray-400 @sm:block'>{task}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </nav>

      {steps[active].content}

      <div className='flex items-center justify-between gap-3 pb-6'>
        {active > 0 && (
          <Button size='large' onClick={prevStep}>
            <ArrowLeft aria-hidden size={16} /> Back
          </Button>
        )}
        {active < maxStepIndex ? (
          <Button className='ml-auto!' size='large' type='primary' onClick={nextStep}>
            Next: {next.title} <ArrowRight aria-hidden size={16} />
          </Button>
        ) : (
          <Link
            href='/dashboard/features'
            className='inline-flex min-h-10 items-center gap-2 rounded-lg bg-purple-700! px-4 font-medium text-white! hover:bg-purple-600!'
          >
            View features <ArrowRight aria-hidden size={16} />
          </Link>
        )}
      </div>
    </>
  )
}

SetupPage.getLayout = function getLayout(page: ReactElement) {
  return (
    <DashboardShell
      seo={{
        canonicalUrl: 'https://dotabod.com/dashboard',
        description:
          'Manage your Dotabod settings and features to enhance your Dota 2 streaming experience.',
        noindex: true,
        title: 'Dashboard | Dotabod',
      }}
    >
      {page}
    </DashboardShell>
  )
}

export const getServerSideProps = requireDashboardAccess()

export default SetupPage
