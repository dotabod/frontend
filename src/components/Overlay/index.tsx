import { captureException } from '@sentry/nextjs'
import { Alert, App, Spin } from 'antd'
import { clsx } from 'clsx'
import { AnimatePresence, m } from 'framer-motion'
import Image from 'next/image'
import { useParams } from 'next/navigation'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { EffectCallback } from 'react'
import { useDispatch } from 'react-redux'
import { z } from 'zod'

import { InGameOutsideCenterV2 } from '@/components/Overlay/blocker/in-game-v-2'
import { PickScreenOverlays } from '@/components/Overlay/blocker/pick-screen-overlays'
import { ChatMessagesOverlay } from '@/components/Overlay/chat-messages-overlay'
import { InGameOverlays } from '@/components/Overlay/in-game-overlays'
import { MainScreenOverlays } from '@/components/Overlay/main-screen-overlays'
import { useReloadWithoutSettings } from '@/components/Overlay/overlay-error'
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
import { OverlayDevMode } from '@/lib/hooks/use-is-dev-mode'
import { useNotablePlayers } from '@/lib/hooks/use-notable-players'
import { useOBS } from '@/lib/hooks/use-obs'
import { useSettingEnabled } from '@/lib/hooks/use-setting-enabled'
import { useSocket } from '@/lib/hooks/use-socket'
import type { BetData, WinChance, wlType } from '@/lib/hooks/use-socket'
import { useStreamOfflineNotification } from '@/lib/hooks/use-stream-offline-notification'
import { useUpdateSetting } from '@/lib/hooks/use-update-setting'
import { useWindowSize } from '@/lib/hooks/use-window-size'
import { motionProps } from '@/ui/utils'

import { RestrictFeature } from '../restrict-feature'
import { OverlayV2 } from './blocker/pick-blocker-v-2'
import { OverlayViewport } from './blocker/viewport'
import { ChatProvider, useChatDispatch } from './chat-state'
import { AnimatedLastFm } from './lastfm/animated-last-fm'
import { useOverlayRank } from './rank/use-overlay-rank'

const DevControls = lazy(async () => {
  const controls = await import('./dev-controls')
  return { default: controls.DevControls }
})
const DevModeToggle = lazy(async () => {
  const controls = await import('./dev-controls')
  return { default: controls.DevModeToggle }
})

const settingsError = z.object({ message: z.string().optional(), status: z.number() })

// The overlay mounts after hydration. These values stay fixed for the life of
// the browser source. Chromium versions before 127 need the OBS compatibility CSS.
const readEnvironment = () => ({
  isDevMode: isDev(),
  isInIframe: window.self !== window.top,
  isOldObs:
    Number(/Chrome\/(?<version>\d+)/u.exec(navigator.userAgent)?.groups?.version ?? '999') < 127,
})

const WaitingForDota = () => (
  <m.div key='not-detected' {...motionProps}>
    <div id='not-detected'>
      <div className='flex h-screen items-center justify-center'>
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
  </m.div>
)

const DevImage = ({ block }: { block: blockType }) => {
  const { height, width } = useWindowSize()
  const prefix = Math.round((width / height) * 9) === 21 ? '21-9-' : ''
  const screen = block.type === 'spectator' ? 'playing' : (block.type ?? 'main-menu')
  return (
    <Image
      width={width}
      height={height}
      alt={`${block.type} dev screenshot`}
      src={`/images/dev/${prefix}${screen}.png`}
    />
  )
}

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

  return {
    block,
    pollData,
    radiantWinChance,
    setBlock,
    setPollData,
    setRadiantWinChance,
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
  const { userId } = useParams()
  const dispatch = useDispatch()
  const isDotabodDisabled = useSettingEnabled(Settings.commandDisable)
  const { original, error, mutate: refreshSettings } = useUpdateSetting()
  useReloadWithoutSettings({ error, original })
  const [connected, setConnected] = useState(false)
  const [showDevImage, setShowDevImage] = useState(true)
  const [showMainScreenOverlay, setShowMainScreenOverlay] = useState(false)
  const reportedErrorStatus = useRef<number | null>(null)

  const {
    block,
    pollData,
    radiantWinChance,
    setBlock,
    setPollData,
    setRadiantWinChance,
    setWL,
    wl,
  } = useGameState(isDevMode)
  const [betData, setBetData] = useState<BetData | null>(null)
  const [paused, setPaused] = useState(false)
  const { roshan, setRoshan } = useRoshan()
  const { aegis, setAegis } = useAegis()
  const { notablePlayers, setNotablePlayers } = useNotablePlayers()
  const dispatchChat = useChatDispatch()
  const { rankImageDetails, setRankImageDetails } = useOverlayRank(
    original,
    isDevMode ? devRank : undefined,
  )
  const { status, message } = error === undefined ? {} : (settingsError.safeParse(error).data ?? {})
  const is404 = status === 404

  // Delay only the first connection. Once shown the main menu stays available
  // across short disconnects, subject to the socket's stale-block protection.
  useEffect((): ReturnType<EffectCallback> => {
    if (!connected || showMainScreenOverlay) {
      return
    }
    const timer = setTimeout(() => {
      setShowMainScreenOverlay(true)
    }, 10_000)
    return () => {
      clearTimeout(timer)
    }
  }, [connected, showMainScreenOverlay])

  useStreamOfflineNotification(original?.stream_online, notification, refreshSettings)

  useEffect(() => {
    // Transient failures are retried by SWR. 5xx responses are reported by
    // the settings API. Report other unexpected statuses once.
    if (status === undefined || is404) {
      reportedErrorStatus.current = null
    } else if (status < 500 && reportedErrorStatus.current !== status) {
      reportedErrorStatus.current = status
      captureException(new Error('Error in overlay page fetching settings'), {
        extra: { message, status },
      })
    }

    if (is404) {
      notification.open({
        description: 'Please delete your overlay and setup Dotabod again by visiting dotabod.com',
        duration: 0,
        key: 'auth-error',
        title: 'Authentication failed',
        placement: 'bottomLeft',
        type: 'error',
      })
    } else {
      notification.destroy('auth-error')
    }
  }, [status, message, notification, is404])

  useSocket({
    dispatch,
    dispatchChat,
    refreshSettings,
    setAegis,
    setBetData,
    setBlock,
    setConnected,
    setNotablePlayers,
    setPaused,
    setPollData,
    setRadiantWinChance,
    setRankImageDetails,
    setRoshan,
    setWL,
    userId,
  })

  useOBS({ block, connected })

  if (is404) {
    // Return minimal content for 404s to reduce resource usage
    // This helps when users mistype URLs or accounts are deleted
    return (
      <>
        <title>Dotabod | Invalid Overlay URL</title>
        <meta name='robots' content='noindex' />
        <style>{`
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
        <m.div
          className={clsx('absolute right-0 mt-9 block max-w-xs')}
          key='not-live'
          {...motionProps}
        >
          <Alert title='Dotabod is disabled!' />
        </m.div>
        <DevImage key='dev-image' block={block} />
      </>
    ) : null
  }

  // Main overlay content for valid users
  return (
    <>
      {isOldObs && <style>@import url(/styles/obs-compat.css);</style>}
      <style>{`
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
          />
        </Suspense>
      )}
      <OverlayViewport>
        <AnimatePresence>
          {isInIframe && rankImageDetails.notLoaded === true && (
            <WaitingForDota key='not-detected' />
          )}

          <OverlayV2 key='main-layer'>
            <RestrictFeature feature='livePolls'>
              <PollOverlays
                providerAccountId={original.Account?.providerAccountId}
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
                locale={original.locale}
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
          </OverlayV2>

          <InGameOutsideCenterV2 key='chat-layer'>
            <RestrictFeature feature='autoTranslate'>
              <ChatMessagesOverlay />
            </RestrictFeature>
          </InGameOutsideCenterV2>

          <InGameOverlays
            key='in-game-overlays'
            betaTester={original.beta_tester}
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

          {isDevMode && showDevImage && <DevImage key='dev-image' block={block} />}
        </AnimatePresence>
      </OverlayViewport>
      <DevelopmentToggle />
    </>
  )
}

const OverlayPage = () => {
  const environment = readEnvironment()
  return (
    <OverlayDevMode value={environment.isDevMode}>
      <ChatProvider>
        <OverlayContent {...environment} />
      </ChatProvider>
    </OverlayDevMode>
  )
}

export default OverlayPage
