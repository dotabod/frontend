import { OBSWebSocket } from 'obs-websocket-js'
import type { OBSResponseTypes } from 'obs-websocket-js'
import { describe, expect, it, vi } from 'vitest'

import { installOverlay, readScenes } from '../obs-scenes'

const canvas = { baseHeight: 1080, baseWidth: 1920, url: 'https://example.test/overlay/fixture' }
const sourceName = '[dotabod] main overlay'

describe(readScenes, () => {
  it('reads scene contents concurrently and preserves scene order', async () => {
    const socket = new OBSWebSocket()
    const pending = Promise.withResolvers<{ sceneItems: { sourceName: string }[] }>()
    const scenes = [
      { sceneName: 'Dota', sceneUuid: 'a' },
      { sceneName: 'Stream', sceneUuid: 'b' },
    ]
    const request = vi
      .spyOn(socket, 'call')
      .mockResolvedValueOnce({
        currentPreviewSceneName: 'Dota',
        currentPreviewSceneUuid: 'a',
        currentProgramSceneName: 'Stream',
        currentProgramSceneUuid: 'b',
        scenes,
      })
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce({ sceneItems: [] })
    const result = readScenes(socket)
    await Promise.resolve()
    expect(request).toHaveBeenNthCalledWith(3, 'GetSceneItemList', { sceneUuid: 'b' })
    pending.resolve({ sceneItems: [{ sourceName }] })
    await expect(result).resolves.toStrictEqual([
      { ...scenes[0], installed: true },
      { ...scenes[1], installed: false },
    ])
  })
})

describe(installOverlay, () => {
  it('creates and locks one global browser input and reuses it on the second scene', async () => {
    const socket = new OBSWebSocket()
    const request = vi
      .spyOn(socket, 'call')
      .mockResolvedValueOnce({ sceneItems: [] })
      .mockResolvedValueOnce({ sceneItems: [] })
      .mockResolvedValueOnce({ inputs: [] })
      .mockResolvedValueOnce({ inputUuid: 'input', sceneItemId: 1 })
      .mockResolvedValueOnce(undefined satisfies OBSResponseTypes['SetSceneItemLocked'])
      .mockResolvedValueOnce({ sceneItemId: 2 })
      .mockResolvedValueOnce(undefined satisfies OBSResponseTypes['SetSceneItemLocked'])
    const added = await installOverlay(socket, ['a', 'b'], canvas, new AbortController().signal)
    expect(added).toBe(2)
    expect(request.mock.calls.map(([name]) => name)).toStrictEqual([
      'GetSceneItemList',
      'GetSceneItemList',
      'GetInputList',
      'CreateInput',
      'SetSceneItemLocked',
      'CreateSceneItem',
      'SetSceneItemLocked',
    ])
    expect(request).toHaveBeenNthCalledWith(6, 'CreateSceneItem', {
      sceneItemEnabled: true,
      sceneUuid: 'b',
      sourceName,
    })
  })

  it('avoids creating an input if OBS has already added it to the selected scene', async () => {
    const socket = new OBSWebSocket()
    const request = vi.spyOn(socket, 'call').mockResolvedValueOnce({ sceneItems: [{ sourceName }] })
    await expect(installOverlay(socket, ['a'], canvas, new AbortController().signal)).resolves.toBe(
      0,
    )
    expect(request).toHaveBeenCalledOnce()
  })
})
