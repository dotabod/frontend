import { captureException } from '@sentry/nextjs'
import { useEffect, useEffectEvent } from 'react'
import type { Dispatch, EffectCallback, SetStateAction } from 'react'
import { io } from 'socket.io-client'
import type { Socket } from 'socket.io-client'
import { z } from 'zod'

import { addChatMessage } from '@/components/Overlay/chat-queue'
import type { ChatAction } from '@/components/Overlay/chat-queue'
import type { NotablePlayer } from '@/components/Overlay/notable-players'
import type { PollData } from '@/components/Overlay/poll-overlay'
import type { blockType } from '@/lib/dev-consts'
import { reportOverlayPage } from '@/lib/diagnostics/report-overlay-page'
import { fetcher } from '@/lib/fetcher'
import type { getMatchData } from '@/lib/hooks/open-dota-api'
import type { AegisState, RoshanState } from '@/lib/hooks/rosh'
import { createHandshakeGuard } from '@/lib/hooks/socket-handshake-guard'
import { getRankImage } from '@/lib/ranks'
import type { RankType } from '@/lib/ranks'

import {
  setMinimapDataBuildings,
  setMinimapDataCouriers,
  setMinimapDataCreeps,
  setMinimapDataHeroes,
  setMinimapDataHeroUnits,
  setMinimapStatus,
} from '../redux/store'

// While the connection is down the game can move on without the overlay hearing about it. Two
// blockers would then cover the match the streamer loads into: strategy-2, the last one in hero
// selection, and the main menu's queue blocker. Past this grace period strategy-2 gives way to
// the in-game blockers and the main menu blockers are hidden. Earlier draft blockers stay up so
// picks remain hidden.
const LINK_LOSS_GRACE_MS = 10_000
// On reconnect the server resends any active blocker but sends nothing for the main menu, so
// hearing nothing this long after reconnecting from a long outage means there is no blocker.
const RECONNECT_RESYNC_MS = 5000

const noBlock: blockType = { matchId: null, team: null, type: null }

const expireStaleBlock = function expireStaleBlock(block: blockType): blockType {
  if (block.type === 'strategy-2') {
    return { ...block, type: 'playing' }
  }
  if (block.type === null) {
    return { ...block, type: 'empty' }
  }
  return block
}

const handleOverlayDiagnosticProbe = function handleOverlayDiagnosticProbe(
  userId: string | string[] | undefined,
): void {
  if (userId === undefined || Array.isArray(userId) || window.obsstudio === undefined) {
    return
  }
  void reportOverlayPage(userId)
}

export interface WinChance {
  value: number
  time: number
  visible: boolean
}

export interface WLRecord {
  win: number
  lose: number
  type: string
}

export interface WLData {
  records: WLRecord[]
  statsDays: number | null
  statsDaysTotal?: number | null
}

export type wlType = WLData

type MinimapLayer = Parameters<typeof setMinimapDataHeroes>[0]
type MinimapStatusData = Parameters<typeof setMinimapStatus>[0]

export interface ChatMessage {
  message: string
  timestamp?: number
}

export interface RankImageDetails {
  image: string | null
  rank: number | null
  leaderboard: number | null
  notLoaded?: boolean
}

export interface BetData {
  title: string
  endDate: PollData['endDate']
  outcomes: { title: string; totalVotes: number; channelPoints: number }[]
}

interface UseSocketProps {
  openSocket?: (...args: Parameters<typeof io>) => OverlayTransport
  dispatch: (action: MinimapAction) => MinimapAction
  userId: string | string[] | undefined
  refreshSettings: () => void
  setPollData: Dispatch<SetStateAction<PollData | null>>
  setBetData: Dispatch<SetStateAction<BetData | null>>
  setBlock: Dispatch<SetStateAction<blockType>>
  setPaused: Dispatch<SetStateAction<boolean>>
  setAegis: Dispatch<SetStateAction<AegisState>>
  setNotablePlayers: Dispatch<SetStateAction<NotablePlayer[]>>
  setRoshan: Dispatch<SetStateAction<RoshanState>>
  setConnected: Dispatch<SetStateAction<boolean>>
  setRankImageDetails: (details: RankImageDetails) => void
  setWL: Dispatch<SetStateAction<wlType>>
  setRadiantWinChance: Dispatch<SetStateAction<WinChance | null>>
  dispatchChat: Dispatch<ChatAction>
}

type WireBlockType = blockType & {
  state?: string
}

interface HeroDataRequest {
  allTime: boolean
  heroId: number
  steam32Id: number
}

const heroRecord = z.object({ lose: z.number(), win: z.number() })

interface MatchDataRequest {
  heroSlot: number
  matchId: string
}

type MatchDataAcknowledge = (data: Awaited<ReturnType<typeof getMatchData>> | null) => void

const loadMatchData = async (
  { matchId, heroSlot }: MatchDataRequest,
  acknowledge: MatchDataAcknowledge,
) => {
  try {
    const { getMatchData: loadMatch } = await import('@/lib/hooks/open-dota-api')
    acknowledge(await loadMatch(matchId, heroSlot))
  } catch (error) {
    captureException(error)
    acknowledge(null)
  }
}

type LayerAction = ReturnType<
  | typeof setMinimapDataHeroes
  | typeof setMinimapDataBuildings
  | typeof setMinimapDataCreeps
  | typeof setMinimapDataHeroUnits
  | typeof setMinimapDataCouriers
>

type MinimapAction = LayerAction | ReturnType<typeof setMinimapStatus>

// Each event replaces an entire layer. Only its latest snapshot before paint
// needs to reach Redux, and a hidden OBS source retains at most five snapshots.
const createLayerQueue = (dispatch: UseSocketProps['dispatch']) => {
  const pending = new Map<string, LayerAction>()
  let frame: number | null = null
  const flush = () => {
    frame = null
    for (const action of pending.values()) {
      dispatch(action)
    }
    pending.clear()
  }
  return {
    dispose() {
      if (frame !== null) {
        window.cancelAnimationFrame(frame)
      }
      pending.clear()
    },
    queue(action: LayerAction) {
      pending.set(action.type, action)
      frame ??= window.requestAnimationFrame(flush)
    },
  }
}

interface OverlayEvents {
  DATA_buildings: [MinimapLayer]
  DATA_heroes: [MinimapLayer]
  DATA_couriers: [MinimapLayer]
  DATA_creeps: [MinimapLayer]
  DATA_hero_units: [MinimapLayer]
  STATUS: [MinimapStatusData]
  requestHeroData: [HeroDataRequest, (record: z.infer<typeof heroRecord>) => void]
  requestMatchData: [MatchDataRequest, MatchDataAcknowledge]
  block: [WireBlockType]
  paused: [boolean]
  'notable-players': [NotablePlayer[]]
  // The server clears either timer by sending an empty object
  'aegis-picked-up': [Partial<AegisState> | null | undefined]
  chatMessage: [ChatMessage]
  'roshan-killed': [Partial<RoshanState> | null | undefined]
  connect: []
  connect_error: [Error]
  disconnect: [string]
  'refresh-settings': []
  'diagnostic-overlay-probe': []
  channelPollOrBet: [PollData | BetData, string]
  'update-medal': [RankType]
  'update-wl': [WLRecord[], (number | null)?, (number | null)?]
  'update-radiant-win-chance': [WinChance | null | undefined]
  refresh: []
}
type SocketListener = Parameters<Socket['on']>[1]

interface OverlayTransport {
  active: boolean
  connected: boolean
  connect: () => void
  disconnect: () => void
  emit: (event: 'diagnostic-heartbeat') => void
  io: {
    on: (event: 'open' | 'close' | 'ping', listener: () => void) => void
    off: (event: 'open' | 'close' | 'ping', listener: () => void) => void
  }
  on: (event: string, listener: SocketListener) => void
  off: (event: string, listener: SocketListener) => void
}

const createListeners = (socket: OverlayTransport, onReceive: () => void) => {
  const subscriptions = new Map<string, SocketListener>()
  return {
    add<Event extends keyof OverlayEvents>(
      event: Event,
      handle: (...args: OverlayEvents[Event]) => void | Promise<void>,
    ) {
      const listener = (...args: OverlayEvents[Event]) => {
        if (event !== 'disconnect' && event !== 'connect_error') {
          onReceive()
        }
        void handle(...args)
      }
      socket.on(event, listener)
      subscriptions.set(event, listener)
    },
    dispose() {
      for (const [event, listener] of subscriptions) {
        socket.off(event, listener)
      }
      subscriptions.clear()
    },
  }
}

export const useSocket = ({
  userId,
  openSocket = io,
  dispatch,
  refreshSettings: mutate,
  setPollData,
  setBetData,
  setBlock,
  setPaused,
  setAegis,
  setNotablePlayers,
  setRoshan,
  setConnected,
  setRankImageDetails,
  setWL,
  setRadiantWinChance,
  dispatchChat,
}: UseSocketProps) => {
  const refreshSettings = useEffectEvent(mutate)
  const updateRank = useEffectEvent((rank: RankType) => {
    setRankImageDetails(getRankImage(rank))
  })

  useEffect((): ReturnType<EffectCallback> => {
    if (userId === undefined || userId === '') {
      return
    }

    let lastReceivedTime = Date.now()
    let blockTimeout: NodeJS.Timeout | null = null
    let pendingPlayingBlock: blockType | null = null
    let linkLossTimeout: NodeJS.Timeout | null = null
    let resyncTimeout: NodeJS.Timeout | null = null
    // Set once an outage outlasts the grace period, until the server sends a blocker again
    let isAwaitingResync = false

    const clearLinkLossTimeout = () => {
      if (linkLossTimeout !== null) {
        clearTimeout(linkLossTimeout)
        linkLossTimeout = null
      }
    }

    const clearResyncTimeout = () => {
      if (resyncTimeout !== null) {
        clearTimeout(resyncTimeout)
        resyncTimeout = null
      }
    }

    // The effect owns this transport. A subsequent overlay URL must connect
    // with its own token, and leaving the overlay must stop reconnect attempts.
    const socket = openSocket(process.env.NEXT_PUBLIC_GSI_WEBSOCKET_URL, {
      auth: { token: userId },
      reconnection: true,
      reconnectionAttempts: Number.POSITIVE_INFINITY,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 20_000,
    })
    const handshakeGuard = createHandshakeGuard(socket)

    // All traffic, including socket.io pings, counts toward connection health.
    const updateLastReceived = () => {
      lastReceivedTime = Date.now()
    }
    socket.io.on('ping', updateLastReceived)

    // Monitor for stale connections
    const connectionMonitor = setInterval(() => {
      if (Date.now() - lastReceivedTime > 45_000 && !handshakeGuard.isBackingOff()) {
        // 45s = 3 missed pings
        console.log('Connection appears stale, reconnecting...')
        socket.disconnect()
        socket.connect()
      }
    }, 15_000)

    const diagnosticHeartbeat = setInterval(() => {
      if (socket.connected) {
        socket.emit('diagnostic-heartbeat')
      }
    }, 60_000)

    const handleTransportOpen = () => {
      updateLastReceived()
      handshakeGuard.opened()
    }
    socket.io.on('open', handleTransportOpen)
    socket.io.on('close', handshakeGuard.closed)

    const layers = createLayerQueue(dispatch)
    const listeners = createListeners(socket, updateLastReceived)
    listeners.add('DATA_buildings', (data) => {
      layers.queue(setMinimapDataBuildings(data))
    })

    listeners.add('DATA_heroes', (data) => {
      layers.queue(setMinimapDataHeroes(data))
    })

    listeners.add('DATA_couriers', (data) => {
      layers.queue(setMinimapDataCouriers(data))
    })

    listeners.add('DATA_creeps', (data) => {
      layers.queue(setMinimapDataCreeps(data))
    })
    listeners.add('DATA_hero_units', (data) => {
      layers.queue(setMinimapDataHeroUnits(data))
    })
    listeners.add('STATUS', (data) => {
      dispatch(setMinimapStatus(data))
    })

    listeners.add('requestHeroData', async ({ allTime, heroId, steam32Id }, acknowledge) => {
      const response: unknown = await fetcher(
        `https://api.opendota.com/api/players/${steam32Id}/wl/?hero_id=${heroId}&having=1${
          allTime ? '' : '&date=30'
        }`,
      )
      acknowledge(heroRecord.safeParse(response).data ?? { lose: 0, win: 0 })
    })

    listeners.add('requestMatchData', (payload, acknowledge) => {
      void loadMatchData(payload, acknowledge)
    })

    listeners.add('block', (data) => {
      isAwaitingResync = false
      clearResyncTimeout()
      const isMainScreenState = [
        'DOTA_GAMERULES_STATE_INIT',
        'DOTA_GAMERULES_STATE_POST_GAME',
      ].includes(data.state ?? '')
      const normalizedData: blockType =
        data.type === 'empty' && isMainScreenState ? { ...data, type: null } : data

      if (normalizedData.type === 'playing') {
        pendingPlayingBlock = normalizedData
        if (blockTimeout !== null) {
          return
        }
        blockTimeout = setTimeout(() => {
          if (pendingPlayingBlock !== null) {
            setBlock(pendingPlayingBlock)
          }
          pendingPlayingBlock = null
          blockTimeout = null
        }, 5000)
        return
      }

      if (blockTimeout !== null) {
        clearTimeout(blockTimeout)
        blockTimeout = null
      }
      pendingPlayingBlock = null
      setBlock(normalizedData)
    })
    listeners.add('paused', (data) => {
      setPaused(data)
    })
    listeners.add('notable-players', (data) => {
      setNotablePlayers(data)
    })
    listeners.add('aegis-picked-up', (data) => {
      if (data === null || data === undefined) {
        return
      }
      setAegis({ expireS: 0, playerId: null, ...data })
    })
    listeners.add('chatMessage', (data) => {
      dispatchChat(addChatMessage(data))
    })
    listeners.add('roshan-killed', (data) => {
      if (data === null || data === undefined) {
        return
      }
      setRoshan({ count: 0, maxS: 0, minS: 0, ...data })
    })
    listeners.add('connect', () => {
      console.log('Socket connected event fired')
      handshakeGuard.connected()
      clearLinkLossTimeout()
      if (isAwaitingResync) {
        resyncTimeout = setTimeout(() => {
          resyncTimeout = null
          isAwaitingResync = false
          setBlock(noBlock)
        }, RECONNECT_RESYNC_MS)
      }
      refreshSettings()
      setConnected(true)
    })
    listeners.add('connect_error', (connectionError) => {
      console.error('Connection error event fired:', connectionError)
      setConnected(false)
      // socket.io keeps retrying network failures itself. It gives up only when the server refuses
      // the connection, which leaves the socket inactive.
      if (!socket.active) {
        handshakeGuard.rejected()
      }
    })
    listeners.add('disconnect', (reason) => {
      console.log('Socket disconnected event fired:', reason)
      setConnected(false)
      clearLinkLossTimeout()
      clearResyncTimeout()
      linkLossTimeout = setTimeout(() => {
        linkLossTimeout = null
        isAwaitingResync = true
        setBlock(expireStaleBlock)
      }, LINK_LOSS_GRACE_MS)
    })

    listeners.add('refresh-settings', () => {
      refreshSettings()
    })

    listeners.add('diagnostic-overlay-probe', () => {
      handleOverlayDiagnosticProbe(userId)
    })

    listeners.add('channelPollOrBet', (data, eventName) => {
      const isEnd = eventName.includes('End') || eventName.includes('Lock')
      if (eventName.includes('Poll')) {
        setPollData(isEnd || !('choices' in data) ? null : data)
      } else {
        setBetData(isEnd || !('outcomes' in data) ? null : data)
      }
    })

    listeners.add('update-medal', (deets) => {
      updateRank(deets)
    })

    listeners.add('update-wl', (records, statsDays = null, statsDaysTotal = null) => {
      setWL({ records, statsDays, statsDaysTotal })
    })

    listeners.add('update-radiant-win-chance', (chanceDetails) => {
      if (chanceDetails === null || chanceDetails === undefined) {
        setRadiantWinChance((prev) => (prev?.visible === true ? { ...prev, visible: false } : prev))
        return
      }
      setRadiantWinChance({ ...chanceDetails, visible: true })
    })

    listeners.add('refresh', () => {
      refreshSettings()
    })

    // Clean up
    return () => {
      layers.dispose()
      clearInterval(connectionMonitor)
      clearInterval(diagnosticHeartbeat)
      clearLinkLossTimeout()
      clearResyncTimeout()
      if (blockTimeout !== null) {
        clearTimeout(blockTimeout)
      }
      socket.io.off('ping', updateLastReceived)
      socket.io.off('open', handleTransportOpen)
      socket.io.off('close', handshakeGuard.closed)
      handshakeGuard.dispose()

      listeners.dispose()
      socket.disconnect()
    }
  }, [
    dispatch,
    openSocket,
    setAegis,
    setBetData,
    setBlock,
    dispatchChat,
    setConnected,
    setNotablePlayers,
    setPaused,
    setPollData,
    setRadiantWinChance,
    setRoshan,
    setWL,
    userId,
  ])
}
