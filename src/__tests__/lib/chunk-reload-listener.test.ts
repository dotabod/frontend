import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Does what Vite's preload helper does when a chunk fails: dispatch the event, then reject.
const failImport = async (cause: Error): Promise<never> => {
  await Promise.resolve()
  window.dispatchEvent(
    Object.assign(new Event('vite:preloadError', { cancelable: true }), { payload: cause }),
  )
  throw cause
}

const chunkError = () => new Error('Failed to fetch dynamically imported module: /chunk.js')

describe('reloadOnChunkError listener', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.useFakeTimers()
    sessionStorage.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('reloads for a page chunk but not for an optional one', async () => {
    const reload = vi.spyOn(window.location, 'reload').mockReturnValue()
    const { importOptional, reloadOnChunkError } = await import('@/lib/chunk-reload')
    reloadOnChunkError()

    const optional = chunkError()
    await expect(importOptional(async () => await failImport(optional))).rejects.toBe(optional)
    await vi.runAllTimersAsync()
    expect(reload).not.toHaveBeenCalled()

    const required = chunkError()
    await expect(failImport(required)).rejects.toBe(required)
    await vi.runAllTimersAsync()
    expect(reload).toHaveBeenCalledOnce()
  })
})
