import { captureException } from '@sentry/nextjs'
import { message } from 'antd'
import type { OBSWebSocket } from 'obs-websocket-js'

import type { useTrack } from '@/lib/track'

import { installOverlay, readScenes } from './obs-scenes'

export interface ObsCredentials {
  port: number
  password: string
}

interface ObsError {
  code: 'VERSION_TOO_OLD' | 'VERSION_TOO_NEW' | 'RETRY'
  message: string
  actionable: boolean
}

export interface ObsStatus {
  connected: boolean
  error?: ObsError
  scenes?: Awaited<ReturnType<typeof readScenes>>
  refresh?: () => void
  install?: (ids: string[]) => void
  busy?: boolean
}

type Track = ReturnType<typeof useTrack>
interface ConnectionOptions {
  credentials: ObsCredentials
  overlayUrl: string
  report: (status: ObsStatus) => void
  track: Track
}

const versionWarning = (version: string, track: Track): ObsError | undefined => {
  const [major, minor, patch] = version.split('.').map(Number)
  const oldRelease = minor < 2 || (minor === 2 && patch < 3)
  if (major < 30 || (major === 30 && oldRelease)) {
    track('obs/version_error', { version })
    return {
      actionable: true,
      code: 'VERSION_TOO_OLD',
      message: 'OBS version 30.2.3 or above is required',
    }
  }
  if (major >= 31) {
    track('obs/version_warning', { version })
    return {
      actionable: false,
      code: 'VERSION_TOO_NEW',
      message:
        'OBS version 31 or above may cause blank overlay issues. If your overlay loads correctly, you can ignore this warning',
    }
  }
  return undefined
}

const errorText = (cause: unknown) => (cause instanceof Error ? cause.message : 'Unknown error')

const automaticTarget = (scenes: NonNullable<ObsStatus['scenes']>) => {
  const [scene] = scenes
  return scenes.length === 1 && !scene.installed ? [scene.sceneUuid] : []
}

const manageScenes = async (
  socket: OBSWebSocket,
  signal: AbortSignal,
  { overlayUrl, report, track }: ConnectionOptions,
  warning?: ObsError,
) => {
  const video = await socket.call('GetVideoSettings')
  const canvas = { baseHeight: video.baseHeight, baseWidth: video.baseWidth, url: overlayUrl }
  let busy = false
  const status: ObsStatus = { connected: true, error: warning }
  const update = async (selection: string[] = []) => {
    let selected = selection
    if (busy || signal.aborted) {
      return
    }
    busy = true
    if (status.scenes !== undefined) {
      report({ ...status, busy: true })
    }
    let installing = selected.length > 0
    try {
      if (!installing) {
        status.scenes = await readScenes(socket)
        selected = automaticTarget(status.scenes)
        installing = selected.length > 0
      }
      if (installing && !signal.aborted) {
        track('obs/add_to_scene')
        const added = await installOverlay(socket, selected, canvas, signal)
        if (signal.aborted) {
          return
        }
        if (added > 0) {
          message.success(`Overlay added to ${added} scene(s).`)
        }
        // Reload once. Never re-enter automatic setup if OBS didn't add the source.
        installing = false
        status.scenes = await readScenes(socket)
      }
      if (!signal.aborted) {
        report({ ...status })
      }
    } catch (error) {
      if (!signal.aborted) {
        captureException(error)
        track(installing ? 'obs/add_to_scene_error' : 'obs/fetch_scenes_error', {
          error: errorText(error),
        })
        report({
          ...status,
          error: {
            actionable: true,
            code: 'RETRY',
            message: installing ? 'Error adding browser source to scene' : 'Error fetching scenes',
          },
        })
      }
    } finally {
      busy = false
    }
  }

  status.refresh = () => {
    track('obs/refresh_scenes')
    void update()
  }
  status.install = (ids) => {
    void update(ids)
  }
  await update()
}

export const openObs = (options: ConnectionOptions) => {
  const { credentials, report, track } = options
  const controller = new AbortController()
  const { signal } = controller
  let socket: OBSWebSocket | undefined
  const fail = (text: string, event: string, cause: unknown) => {
    if (signal.aborted) {
      return
    }
    controller.abort()
    report({
      connected: false,
      error: { actionable: true, code: 'RETRY', message: text },
    })
    track(event, { error: errorText(cause) })
  }

  const onClose = (cause: unknown) => {
    fail('Connection to OBS lost', 'obs/connection_closed', cause)
  }
  const onError = (cause: unknown) => {
    fail('Connection error', 'obs/connection_error', cause)
  }
  const disconnect = async (obs: OBSWebSocket) => {
    obs.off('ConnectionClosed', onClose)
    obs.off('ConnectionError', onError)
    try {
      await obs.disconnect()
    } catch (error) {
      captureException(error)
    }
  }

  const connect = async () => {
    try {
      const { OBSWebSocket, EventSubscription } = await import('obs-websocket-js')
      if (signal.aborted) {
        return
      }
      const obs = new OBSWebSocket()
      socket = obs
      obs.on('ConnectionClosed', onClose)
      obs.on('ConnectionError', onError)
      await obs.connect(`ws://localhost:${credentials.port}`, credentials.password, {
        eventSubscriptions: EventSubscription.None,
      })
      if (signal.aborted) {
        return
      }
      track('obs/connect_success', { port: credentials.port })
      const { obsVersion } = await obs.call('GetVersion')
      if (signal.aborted) {
        return
      }
      const error = versionWarning(obsVersion, track)
      if (error?.actionable === true) {
        report({ connected: true, error })
      } else {
        await manageScenes(obs, signal, options, error)
      }
    } catch (error) {
      fail('Error connecting to OBS', 'obs/connection_error', error)
    }
  }

  void connect()
  return () => {
    controller.abort()
    if (socket !== undefined) {
      void disconnect(socket)
    }
  }
}
