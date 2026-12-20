import type { OBSWebSocket } from 'obs-websocket-js'
import { z } from 'zod'

const overlayName = '[dotabod] main overlay'
const sceneSchema = z.object({ sceneName: z.string(), sceneUuid: z.string().min(1) })

interface Canvas {
  baseWidth: number
  baseHeight: number
  url: string
}

const containsOverlay = async (socket: OBSWebSocket, sceneUuid: string) => {
  const { sceneItems } = await socket.call('GetSceneItemList', { sceneUuid })
  return sceneItems.some((item) => item.sourceName === overlayName)
}

// Reading scene contents is independent. Wait for one complete snapshot before
// publishing the options, including which ones already have an overlay.
export const readScenes = async (socket: OBSWebSocket) => {
  const { scenes } = await socket.call('GetSceneList')
  return await Promise.all(
    scenes.map(async (item) => {
      const scene = sceneSchema.parse(item)
      return { ...scene, installed: await containsOverlay(socket, scene.sceneUuid) }
    }),
  )
}

const linkSource = async (socket: OBSWebSocket, sceneUuid: string) => {
  const { sceneItemId } = await socket.call('CreateSceneItem', {
    sceneItemEnabled: true,
    sceneUuid,
    sourceName: overlayName,
  })
  await socket.call('SetSceneItemLocked', { sceneItemId, sceneItemLocked: true, sceneUuid })
}

// OBS inputs are global. Create the browser input once, then reuse that source
// for all remaining scenes so they never race to create a duplicate.
export const installOverlay = async (
  socket: OBSWebSocket,
  selected: string[],
  canvas: Canvas,
  signal: AbortSignal,
) => {
  const fresh = await Promise.all(
    selected.map(async (id) => ((await containsOverlay(socket, id)) ? null : id)),
  )
  const targets = fresh.filter((id) => id !== null)
  if (targets.length === 0 || signal.aborted) {
    return 0
  }

  const { inputs } = await socket.call('GetInputList')
  const exists = inputs.some((input) => input.inputName === overlayName)
  if (!exists && !signal.aborted) {
    const [sceneUuid] = targets
    const { sceneItemId } = await socket.call('CreateInput', {
      inputKind: 'browser_source',
      inputName: overlayName,
      inputSettings: {
        css: '',
        height: canvas.baseHeight,
        url: canvas.url,
        webpage_control_level: 4,
        width: canvas.baseWidth,
      },
      sceneUuid,
    })
    await socket.call('SetSceneItemLocked', { sceneItemId, sceneItemLocked: true, sceneUuid })
  }
  if (!signal.aborted) {
    await Promise.all(
      targets.slice(exists ? 0 : 1).map(async (id) => {
        await linkSource(socket, id)
      }),
    )
  }
  return targets.length
}
