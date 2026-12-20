import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { startInstallerPoll } from '../installer-poll'

const start = () => {
  const onReady = vi.fn<() => void>()
  const onProgress = vi.fn<(step: 2 | 3) => void>()
  const stop = startInstallerPoll({ onProgress, onReady, port: 8089, userId: 'test/user' })
  return { onProgress, onReady, stop }
}

describe(startInstallerPoll, () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('never overlaps a slow status request and discards a response after unmount', async () => {
    const status = Promise.withResolvers<Response>()
    const request = vi.fn<typeof fetch>().mockReturnValue(status.promise)
    vi.stubGlobal('fetch', request)
    const { onReady, onProgress, stop } = start()
    await vi.advanceTimersByTimeAsync(12_000)
    expect(request).toHaveBeenCalledOnce()

    stop()
    status.resolve(new Response())
    await vi.advanceTimersByTimeAsync(10_000)
    expect(request.mock.calls[0][1]?.signal?.aborted).toBeTruthy()
    expect(request).toHaveBeenCalledOnce()
    expect(onReady).not.toHaveBeenCalled()
    expect(onProgress).not.toHaveBeenCalled()
  })

  it('retries a failed token transfer and stops polling after one success', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response())
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValue(new Response())
    vi.stubGlobal('fetch', request)
    const { onProgress, stop } = start()

    await vi.advanceTimersByTimeAsync(3000)
    expect(request).toHaveBeenNthCalledWith(
      2,
      'http://localhost:8089/token?token=test%2Fuser',
      expect.anything(),
    )
    expect(onProgress).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(3000)
    expect(onProgress).toHaveBeenCalledExactlyOnceWith(2)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(onProgress).toHaveBeenNthCalledWith(2, 3)
    expect(request).toHaveBeenCalledTimes(4)
    stop()
  })
})
