import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { startBrowserProbe } from '../start-browser-probe'

const start = () => {
  const disconnect = vi.fn<() => void>()
  const onComplete = vi.fn<(status: 'passed' | 'failed') => void>()
  const listeners = new Map<string, () => void>()
  const stop = startBrowserProbe(
    { endpoint: 'https://test.invalid', onComplete, token: 'fixture' },
    () => ({
      disconnect,
      once: (event, listener) => {
        listeners.set(event, listener)
      },
    }),
  )
  return { disconnect, listeners, onComplete, stop }
}

describe(startBrowserProbe, () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(new Response(new Uint8Array(64 * 1024))),
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('times out a connected socket that never sends readiness after the payload arrives', async () => {
    const { disconnect, listeners, onComplete, stop } = start()
    await vi.advanceTimersByTimeAsync(14_999)
    expect(onComplete).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(onComplete).toHaveBeenCalledExactlyOnceWith('failed')
    listeners.get('diagnostic-ready')?.()
    stop()
    expect(onComplete).toHaveBeenCalledOnce()
    expect(disconnect).toHaveBeenCalledOnce()
  })

  it('clears the deadline once both checks complete', async () => {
    const { disconnect, listeners, onComplete, stop } = start()
    listeners.get('diagnostic-ready')?.()
    await vi.advanceTimersByTimeAsync(1)
    expect(onComplete).toHaveBeenCalledExactlyOnceWith('passed')
    expect(vi.getTimerCount()).toBe(0)
    stop()
    expect(disconnect).toHaveBeenCalledOnce()
  })
})
