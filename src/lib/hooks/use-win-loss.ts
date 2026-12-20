import { useEffect, useRef, useState } from 'react'
import type { EffectCallback } from 'react'
import { io } from 'socket.io-client'

import type { WLData, WLRecord } from './use-socket'

type WinLossResponse = WLData | { error: string }

type WinLossUpdate = (
  records: WLRecord[],
  statsDays?: number | null,
  statsDaysTotal?: number | null,
) => void

export interface WinLossTransport {
  connected: boolean
  disconnect: () => void
  emit: (
    event: 'request-wl',
    options: Pick<UseWinLossOptions, 'statsDays' | 'statsStartDate'>,
    acknowledge: (result: WinLossResponse) => void,
  ) => void
  on: (event: 'connect' | 'update-wl', listener: WinLossUpdate) => void
  off: (event: 'connect' | 'update-wl', listener: WinLossUpdate) => void
}

interface UseWinLossOptions {
  openSocket?: (...args: Parameters<typeof io>) => WinLossTransport
  statsDays?: number | null
  statsStartDate?: string | null
  twitchId?: string | null
  userId?: string | null
}

interface WinLossResult {
  key: string
  response: WinLossResponse
}

export const useWinLoss = function useWinLoss({
  openSocket = io,
  statsDays,
  statsStartDate,
  twitchId,
  userId,
}: UseWinLossOptions) {
  const isPreview = userId !== null && userId !== undefined
  const identifier = isPreview ? userId : twitchId
  const source = `${isPreview ? 'preview' : 'profile'}:${identifier ?? ''}`
  const key = `${source}:${String(statsDays)}:${String(statsStartDate)}`
  const [result, setResult] = useState<WinLossResult | null>(null)
  const current = useRef({ key, statsDays, statsStartDate })
  const request = useRef<((force: boolean) => void) | null>(null)

  // Changing the preview window does not require a new connection. Publish
  // committed options only, so concurrent renders cannot leak into the socket.
  useEffect(() => {
    current.current = { key, statsDays, statsStartDate }
    if (isPreview) {
      request.current?.(false)
    }
  }, [isPreview, key, statsDays, statsStartDate])

  useEffect((): ReturnType<EffectCallback> => {
    if (identifier === undefined || identifier === null || identifier === '') {
      return
    }

    const socket = openSocket(process.env.NEXT_PUBLIC_GSI_WEBSOCKET_URL, {
      auth: isPreview
        ? { client: 'win-loss', token: identifier }
        : { client: 'profile-wl', twitchId: identifier },
      reconnection: true,
      reconnectionAttempts: Number.POSITIVE_INFINITY,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 20_000,
    })
    let lastRequestedKey: string | null = null
    let requestId = 0

    const requestCurrent = (force: boolean) => {
      const options = current.current
      if (!force && (!socket.connected || lastRequestedKey === options.key)) {
        return
      }
      lastRequestedKey = options.key
      requestId += 1
      const id = requestId
      socket.emit(
        'request-wl',
        options.statsDays === undefined && options.statsStartDate === undefined
          ? {}
          : { statsDays: options.statsDays, statsStartDate: options.statsStartDate },
        (response: WinLossResponse) => {
          if (id === requestId) {
            setResult({ key: options.key, response })
          }
        },
      )
    }
    request.current = requestCurrent

    const handleConnect = () => {
      requestCurrent(true)
    }
    const handleUpdate = (
      records: WLRecord[],
      updatedStatsDays: number | null = null,
      statsDaysTotal: number | null = null,
    ) => {
      if (isPreview) {
        requestCurrent(true)
        return
      }
      requestId += 1
      setResult({
        key: current.current.key,
        response: { records, statsDays: updatedStatsDays, statsDaysTotal },
      })
    }

    socket.on('connect', handleConnect)
    socket.on('update-wl', handleUpdate)
    if (socket.connected) {
      handleConnect()
    }

    return () => {
      requestId += 1
      request.current = null
      socket.off('connect', handleConnect)
      socket.off('update-wl', handleUpdate)
      socket.disconnect()
    }
  }, [identifier, isPreview, openSocket])

  const response = result?.key === key ? result.response : null
  const refresh = () => {
    request.current?.(true)
  }

  return {
    error: response && 'error' in response ? response.error : null,
    loading: Boolean(identifier) && response === null,
    refresh,
    wl: response && 'records' in response && Array.isArray(response.records) ? response : null,
  }
}
