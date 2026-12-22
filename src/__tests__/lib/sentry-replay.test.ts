import { describe, expect, it, vi } from 'vitest'

import { createReplayGate } from '@/lib/sentry-replay'

const setup = () => {
  const replay = {
    startBuffering: vi.fn<() => void>(),
    stop: vi.fn<(options?: { flush?: boolean }) => Promise<void>>().mockResolvedValue(),
  }
  const install = vi.fn<() => typeof replay>().mockReturnValue(replay)
  return { install, replay, setReplay: createReplayGate(install) }
}

describe(createReplayGate, () => {
  it('never installs replay without consent', () => {
    const { install, setReplay } = setup()
    setReplay(false)
    setReplay(false)
    expect(install).not.toHaveBeenCalled()
  })

  it('installs once, discards the buffer on withdrawal and resumes on a new opt-in', () => {
    const { install, replay, setReplay } = setup()
    setReplay(true)
    setReplay(true)
    expect(install).toHaveBeenCalledOnce()
    expect(replay.startBuffering).not.toHaveBeenCalled()
    setReplay(false)
    expect(replay.stop).toHaveBeenCalledExactlyOnceWith({ flush: false })
    setReplay(true)
    expect(install).toHaveBeenCalledOnce()
    expect(replay.startBuffering).toHaveBeenCalledOnce()
  })
})
