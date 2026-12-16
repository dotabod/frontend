import * as Sentry from '@sentry/nextjs'
import { Alert, App, Spin } from 'antd'
import { clsx } from 'clsx'
import { AnimatePresence, motion } from 'framer-motion'
import Head from 'next/head'
import Image from 'next/image'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'

import { InGameOutsideCenterV2 } from '@/components/Overlay/blocker/in-game-v-2'
import { PickScreenOverlays } from '@/components/Overlay/blocker/pick-screen-overlays'
import { ChatMessagesOverlay } from '@/components/Overlay/chat-messages-overlay'
import { InGameOverlays } from '@/components/Overlay/in-game-overlays'
import { MainScreenOverlays } from '@/components/Overlay/main-screen-overlays'
import type { PollData } from '@/components/Overlay/poll-overlay'
import { PollOverlays } from '@/components/Overlay/poll-overlays'
import { Settings } from '@/lib/default-settings'
import {
  devBlockTypes,
  devPoll,
  devRadiantWinChance,
  devRank,
  devWL,
  isDev,
} from '@/lib/dev-consts'
import type { blockType } from '@/lib/dev-consts'
import { useAegis, useRoshan } from '@/lib/hooks/rosh'
import { useNotablePlayers } from '@/lib/hooks/use-notable-players'
import { useOBS } from '@/lib/hooks/use-obs'
import { useSettingEnabled } from '@/lib/hooks/use-setting-enabled'
import { useSocket } from '@/lib/hooks/use-socket'
import type { ChatMessage, RankImageDetails, WinChance, wlType } from '@/lib/hooks/use-socket'
import { useStreamOfflineNotification } from '@/lib/hooks/use-stream-offline-notification'
import { useUpdateSetting } from '@/lib/hooks/use-update-setting'
import { useWindowSize } from '@/lib/hooks/use-window-size'
import { getRankDetail } from '@/lib/ranks'
import { motionProps } from '@/ui/utils'

import { RestrictFeature } from '../restrict-feature'
import { OverlayV2 } from './blocker/pick-blocker-v-2'
import { AnimatedLastFm } from './lastfm/animated-last-fm'

const DevControls = lazy(async () => {
  const controls = await import('./dev-controls')
  return { default: controls.DevControls }
})
const DevModeToggle = lazy(async () => {
  const controls = await import('./dev-controls')
  return { default: controls.DevModeToggle }
})

interface PotentialError {
  status?: number
  message?: string
}

// The overlay mounts after hydration. These values stay fixed for the life of
// the browser source. Chromium versions before 127 need the OBS compatibility CSS.
const readEnvironment = () => ({
  isDevMode: isDev(),
  isInIframe: window.self !== window.top,
  isOldObs: Number(/Chrome\/(\d+)/u.exec(navigator.userAgent)?.[1] ?? '999') < 127,
})

const WaitingForDota = ({ height }: { height: number | undefined }) => (
  <motion.div key='not-detected' {...motionProps}>
    <div id='not-detected'>
      <div className='flex items-center justify-center' style={{ height }}>
        <div className='space-y-6 rounded-md bg-gray-300 p-4'>
          <Spin spinning>
            <div className='flex text-center'>
              <div className='ml-3'>
                <h3 className='text-2xl font-medium text-gray-800'>Waiting for Dota</h3>
                <div className='mt-2 text-lg text-gray-700'>
                  <p>Dotabod hasn&apos;t detected your game yet.</p>
                </div>
              </div>
            </div>
          </Spin>
        </div>
      </div>
    </div>
  </motion.div>
)

const DevImage = ({
  block,
  width,
  height,
}: ReturnType<typeof useWindowSize> & { block: blockType }) => (
  <Image
    key='dev-image'
    width={width}
    height={height}
    alt={`${block.type} dev screenshot`}
    src={`/images/dev/${width && height && Math.round((width / height) * 9) === 21 ? '21-9-' : ''}${block.type === 'spectator' ? 'playing' : (block.type ?? 'main-menu')}.png`}
  />
)

const DevelopmentToggle = () => {
  if (process.env.NODE_ENV !== 'development') {
    return null
  }
  return (
    <Suspense fallback={null}>
      <DevModeToggle />
    </Suspense>
  )
}

const useGameState = (isDevMode: boolean) => {
  const [block, setBlock] = useState<blockType>(
    isDevMode
      ? devBlockTypes
      : {
          matchId: null,
          team: null,
          type: null,
        },
  )
  const [pollData, setPollData] = useState<PollData | null>(isDevMode ? devPoll : null)
  const [wl, setWL] = useState<wlType>(
    isDevMode
      ? devWL
      : {
          records: [{ lose: 0, type: 'U', win: 0 }],
          statsDays: null,
        },
  )
  const [radiantWinChance, setRadiantWinChance] = useState<WinChance | null>(
    isDevMode ? devRadiantWinChance : null,
  )

  const [rankImageDetails, setRankImageDetails] = useState<RankImageDetails>(
    isDevMode
      ? devRank
      : {
          image: '0.png',
          leaderboard: 0,
          notLoaded: true,
          rank: 0,
        },
  )

  return {
    block,
    pollData,
    radiantWinChance,
    rankImageDetails,
    setBlock,
    setPollData,
    setRadiantWinChance,
    setRankImageDetails,
    setWL,
    wl,
  }
}

const OverlayContent = ({
  isDevMode,
  isInIframe,
  isOldObs,
}: ReturnType<typeof readEnvironment>) => {
  const { notification } = App.useApp()
  const isDotabodDisabled = useSettingEnabled(Settings.commandDisable)
  const { original, error, mutate: refreshSettings } = useUpdateSetting()
  const { height, width } = useWindowSize()
  const [connected, setConnected] = useState(false)
  const [showDevImage, setShowDevImage] = useState(true)
  const [showMainScreenOverlay, setShowMainScreenOverlay] = useState(false)
  const [hasShownOnce, setHasShownOnce] = useState(false)
  const reportedErrorStatus = useRef<number | null>(null)

  const {
    block,
    pollData,
    radiantWinChance,
    rankImageDetails,
    setBlock,
    setPollData,
    setRadiantWinChance,
    setRankImageDetails,
    setWL,
    wl,
  } = useGameState(isDevMode)
  const [betData, setBetData] = useState<{
    title: string
    endDate: PollData['endDate']
    outcomes: { title: string; totalVotes: number; channelPoints: number }[]
  } | null>(null)
  const [paused, setPaused] = useState(false)
  const { roshan, setRoshan } = useRoshan()
  const { aegis, setAegis } = useAegis()
  const { notablePlayers, setNotablePlayers } = useNotablePlayers()
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])

  const is404 = error && typeof error === 'object' && 'status' in error && error.status === 404

  // Wait 10s after the first connect before showing MainScreenOverlays;
  // Reconnects after that show immediately.
  useEffect(() => {
    if (!connected) {
      return
    }
    if (hasShownOnce) {
      setShowMainScreenOverlay(true)
      return
    }
    const timer = setTimeout(() => {
      setShowMainScreenOverlay(true)
      setHasShownOnce(true)
    }, 10_000)
    return () => {
      clearTimeout(timer)
    }
  }, [connected, hasShownOnce])

  useEffect(() => {
    if (!original) {
      return
    }

    const steamAccount = original.SteamAccount?.[0]
    const rank = getRankDetail(
      steamAccount?.mmr ?? original.mmr ?? 0,
      steamAccount?.leaderboard_rank ?? null,
    )

    if (!rank) {
      return
    }

    const leaderboard =
      'standing' in rank ? rank.standing : (steamAccount?.leaderboard_rank ?? null)

    const rankDetails: {
      image: string
      rank: number
      leaderboard: number | null
      notLoaded: boolean
    } = {
      image: rank.myRank?.image ?? '0.png',
      leaderboard,
      notLoaded: false,
      rank: rank.mmr,
    }

    setRankImageDetails(rankDetails)
  }, [original, setRankImageDetails])

  useStreamOfflineNotification(original?.stream_online, notification, refreshSettings)

  useEffect(() => {
    if (error && !is404) {
      const status = (error as PotentialError)?.status
      // Skip transient network errors (no status -> SWR will retry) and 5xx
      // (already captured server-side in /api/settings). Report each status once.
      const isReportable = typeof status === 'number' && status < 500 && status !== 404
      if (isReportable && reportedErrorStatus.current !== status) {
        reportedErrorStatus.current = status
        Sentry.captureException(new Error('Error in overlay page fetching settings'), {
          extra: {
            message: (error as PotentialError)?.message,
            status,
          },
        })
      }
    } else {
      reportedErrorStatus.current = null
    }

    if (is404) {
      notification.open({
        description: 'Please delete your overlay and setup Dotabod again by visiting dotabod.com',
        duration: 0,
        key: 'auth-error',
        message: 'Authentication failed',
        placement: 'bottomLeft',
        type: 'error',
      })
    } else {
      notification.destroy('auth-error')
    }
  }, [error, notification, is404])

  useSocket({
    setAegis,
    setBetData,
    setBlock,
    setChatMessages,
    setConnected,
    setNotablePlayers,
    setPaused,
    setPollData,
    setRadiantWinChance,
    setRankImageDetails,
    setRoshan,
    setWL,
  })

  useOBS({ block, connected })

  if (is404) {
    // Return minimal content for 404s to reduce resource usage
    // This helps when users mistype URLs or accounts are deleted
    return (
      <>
        {/* oxlint-disable-next-line nextjs/no-duplicate-head -- conditional render path, only one Head per render */}
        <Head>
          <title>Dotabod | Invalid Overlay URL</title>
          <meta name='robots' content='noindex' />
        </Head>
        <style global jsx>{`
          html,
          body {
            overflow: hidden;
            background-color: transparent;
          }
        `}</style>
        <div className='hidden'>Invalid Dotabod overlay URL. Please check your OBS settings.</div>
      </>
    )
  }

  if (isDotabodDisabled) {
    return isDevMode ? (
      <>
        <motion.div
          className={clsx('absolute right-0 mt-9 block max-w-xs')}
          key='not-live'
          {...motionProps}
        >
          <Alert message='Dotabod is disabled!' />
        </motion.div>
        <DevImage key='dev-image' block={block} width={width} height={height} />
      </>
    ) : null
  }

  // Main overlay content for valid users
  return (
    <>
      <Head>
        {/* oxlint-disable-next-line nextjs/no-css-tags -- OBS legacy compatibility stylesheet */}
        {isOldObs && <link rel='stylesheet' href='/styles/obs-compat.css' />}
      </Head>
      <style global jsx>{`
        html,
        body {
          overflow: hidden;
        }
      `}</style>
      {isDevMode && (
        <Suspense fallback={null}>
          <DevControls
            block={block}
            setBlock={setBlock}
            showDevImage={showDevImage}
            setShowDevImage={setShowDevImage}
            chatMessages={chatMessages}
            setChatMessages={setChatMessages}
          />
        </Suspense>
      )}
      <AnimatePresence>
        {isInIframe && rankImageDetails.notLoaded === true && (
          <WaitingForDota key='not-detected' height={height} />
        )}

        <OverlayV2>
          <RestrictFeature feature='livePolls'>
            <PollOverlays
              pollData={pollData}
              setBetData={setBetData}
              setPollData={setPollData}
              betData={betData}
              radiantWinChance={radiantWinChance}
            />
          </RestrictFeature>

          {showMainScreenOverlay && (
            <MainScreenOverlays
              key='main-screen-overlays'
              block={block}
              wl={wl}
              rankImageDetails={rankImageDetails}
            />
          )}

          <PickScreenOverlays
            block={block}
            key='hero-blocker-class'
            rankImageDetails={rankImageDetails}
            wl={wl}
          />

          <RestrictFeature feature='lastFmOverlay'>
            <AnimatedLastFm block={block} />
          </RestrictFeature>

          <InGameOutsideCenterV2>
            <RestrictFeature feature='autoTranslate'>
              <ChatMessagesOverlay chatMessages={chatMessages} />
            </RestrictFeature>
          </InGameOutsideCenterV2>
        </OverlayV2>

        <InGameOverlays
          key='in-game-overlays'
          block={block}
          wl={wl}
          rankImageDetails={rankImageDetails}
          paused={paused}
          roshan={roshan}
          setRoshan={setRoshan}
          setAegis={setAegis}
          aegis={aegis}
          notablePlayers={notablePlayers}
        />

        {isDevMode && showDevImage && (
          <DevImage key='dev-image' block={block} width={width} height={height} />
        )}
      </AnimatePresence>
      <DevelopmentToggle />
    </>
  )
}

const OverlayPage = () => <OverlayContent {...readEnvironment()} />

export default OverlayPage
