import { App, Button } from 'antd'
import { ArrowLeft, ArrowRight, Bitcoin, Check } from 'lucide-react'
import { useSession } from 'next-auth/react'
import Head from 'next/head'
import Link from 'next/link'
import { useRouter } from 'next/router'
import type { NextRouter } from 'next/router'
import { useEffect, useRef } from 'react'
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
import { trackCheckout } from '@/lib/track-checkout'
import { GRACE_PERIOD_END, isInGracePeriod } from '@/utils/subscription'

const paymentDescription = (query: NextRouter['query']) => {
  if (query.trial !== 'true') {
    return 'Thanks for supporting Dotabod! All premium features are now unlocked.'
  }
  let days = Math.trunc(Number(query.trialDays ?? Number.NaN))
  if (!Number.isFinite(days) || query.trialDays === '') {
    days = isInGracePeriod()
      ? Math.ceil((GRACE_PERIOD_END.getTime() - Date.now()) / 86_400_000)
      : 14
  }
  if (query.hasGifts === 'true' && days > 14) {
    const gifts = Number(query.giftCount) > 1 ? 'subscriptions expire' : 'subscription expires'
    return `Your subscription is active! You won't be charged until your gift ${gifts} in ${days} days.`
  }
  const plan = days > 0 ? `${days}-day trial` : 'subscription'
  return `Your ${plan} with full access to all features begins now.`
}

const checkoutProvider = ({ crypto, paypal }: NextRouter['query']) => {
  if (crypto === 'true') {
    return 'crypto'
  }
  return paypal === 'true' ? 'paypal' : 'card'
}

const loadConfetti = async () => await import('canvas-confetti')

const PaymentCelebration = ({ crypto, description }: { crypto: boolean; description: string }) => {
  // oxlint-disable-next-line react-doctor/effect-needs-cleanup -- The cleanup below clears the timer and stops later bursts.
  useEffect(() => {
    let stopped = false
    let timer: number
    if (crypto) {
      document.body.classList.add('crypto-payment-success')
    }
    const celebrate = async () => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        return
      }
      const { default: confetti } = await loadConfetti()
      const colors = crypto
        ? ['#8b5cf6', '#a78bfa', '#f59e0b', '#fbbf24']
        : ['#a786ff', '#fd8bbc', '#eca184', '#f8deb1']
      const end = Date.now() + (crypto ? 3000 : 2000)
      // Bound particle creation independently of the display refresh rate.
      const burst = () => {
        if (stopped || Date.now() >= end) {
          return
        }
        const settings = {
          colors,
          particleCount: crypto ? 6 : 3,
          scalar: crypto ? 1.2 : 1,
          spread: crypto ? 70 : 55,
          startVelocity: crypto ? 75 : 60,
        }
        void confetti({ ...settings, angle: 60, origin: { x: 0, y: 0.5 } })
        void confetti({ ...settings, angle: 120, origin: { x: 1, y: 0.5 } })
        if (crypto) {
          void confetti({
            colors: ['#f59e0b', '#fbbf24'],
            particleCount: 4,
            scalar: 0.7,
            spread: 360,
            startVelocity: 40,
          })
        }
        timer = window.setTimeout(burst, 100)
      }
      burst()
    }
    void celebrate()
    return () => {
      stopped = true
      window.clearTimeout(timer)
      if (crypto) {
        document.body.classList.remove('crypto-payment-success')
      }
    }
  }, [crypto])

  if (!crypto) {
    return <span>{description}</span>
  }
  return (
    <div className='crypto-success-notification animate-glow'>
      <div className='flex items-center'>
        <Bitcoin className='animate-spin-slow me-2 text-amber-400' size={24} />
        <div className='crypto-gradient-text text-lg font-bold'>
          Dotabod Pro Unlocked with Crypto
        </div>
      </div>
      <div className='mt-2 ps-8'>{description}</div>
      <div className='crypto-active-bg pointer-events-none absolute start-0 top-0 h-full w-full' />
    </div>
  )
}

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
      return gsi === true && overlay === true ? 0 : 10_000
    },
  })
  const isLive = Boolean(data?.stream_online)
  const gsiVerified = data?.settings?.some((s) => s.key === SETUP_SIGNAL_KEYS.gsi) ?? false
  const overlayVerified = data?.settings?.some((s) => s.key === SETUP_SIGNAL_KEYS.overlay) ?? false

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

  useEffect(() => {
    if (router.query.paid !== 'true') {
      return
    }

    const crypto = router.query.crypto === 'true'
    trackCheckout('checkout_completed', {
      payment_method: checkoutProvider(router.query),
      trial: router.query.trial === 'true',
    })
    const description = (
      <PaymentCelebration crypto={crypto} description={paymentDescription(router.query)} />
    )
    if (crypto) {
      notification.open({
        className: 'crypto-notification',
        description,
        duration: 55,
        key: 'paid',
        title: '',
      })
    } else {
      notification.success({
        description,
        duration: 55,
        key: 'paid',
        title: 'Dotabod Pro Unlocked',
      })
    }
    const { step } = router.query
    void router.replace(
      { pathname: router.pathname, query: step === undefined ? {} : { step } },
      undefined,
      { shallow: true },
    )
  }, [notification, router])

  if (session.data?.user?.isImpersonating === true) {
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
