import { setTimeout } from 'node:timers/promises'

import { describe, expect, it, vi } from 'vitest'

import { createReplayGate } from '@/lib/sentry-replay'

const setup = () => {
  const replay = {
    startBuffering: vi.fn<() => void>(),
    stop: vi.fn<(options?: { flush?: boolean }) => Promise<void>>().mockResolvedValue(),
  }
  const install = vi.fn<() => typeof replay>().mockReturnValue(replay)
  const load = vi.fn<() => Promise<typeof install>>().mockResolvedValue(install)
  return { install, load, replay, setReplay: createReplayGate(load) }
}

const settle = async () => {
  await setTimeout(0)
}

describe(createReplayGate, () => {
  it('never loads replay without consent', async () => {
    const { load, setReplay } = setup()
    setReplay(false)
    setReplay(false)
    await settle()
    expect(load).not.toHaveBeenCalled()
  })

  it('installs once, discards the buffer on withdrawal and resumes on a new opt-in', async () => {
    const { install, load, replay, setReplay } = setup()
    setReplay(true)
    setReplay(true)
    await settle()
    expect(replay.startBuffering).not.toHaveBeenCalled()
    setReplay(false)
    expect(replay.stop).toHaveBeenCalledExactlyOnceWith({ flush: false })
    setReplay(true)
    await settle()
    expect(load).toHaveBeenCalledOnce()
    expect(install).toHaveBeenCalledOnce()
    expect(replay.startBuffering).toHaveBeenCalledOnce()
  })

  it('does not install when consent is withdrawn while replay loads', async () => {
    const { install, setReplay } = setup()
    setReplay(true)
    setReplay(false)
    await settle()
    expect(install).not.toHaveBeenCalled()
    setReplay(true)
    await settle()
    expect(install).toHaveBeenCalledOnce()
  })

  it('installs once when consent is withdrawn and given again while replay loads', async () => {
    const { install, load, setReplay } = setup()
    setReplay(true)
    setReplay(false)
    setReplay(true)
    await settle()
    expect(load).toHaveBeenCalledOnce()
    expect(install).toHaveBeenCalledOnce()
  })

  it('survives a failed load and tries again on the next opt-in', async () => {
    const { install, load, setReplay } = setup()
    load.mockRejectedValueOnce(new Error('Failed to fetch dynamically imported module'))
    setReplay(true)
    await settle()
    expect(install).not.toHaveBeenCalled()
    setReplay(false)
    setReplay(true)
    await settle()
    expect(install).toHaveBeenCalledOnce()
  })
})
