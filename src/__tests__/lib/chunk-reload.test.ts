import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  chunkReloadDelay,
  isChunkLoadError,
  isRecoveringFromChunkError,
  reloadAfterChunkError,
} from '@/lib/chunk-reload'

const page = () => ({ reload: vi.fn<() => void>() })
const scheduler = () => vi.fn<(reload: () => void, delayMs: number) => void>()

describe(reloadAfterChunkError, () => {
  beforeEach(() => {
    sessionStorage.clear()
  })

  it('reloads a page whose chunk failed to load', () => {
    const current = page()
    const schedule = scheduler()

    reloadAfterChunkError(current, sessionStorage, 1_000_000, schedule)

    expect(current.reload).toHaveBeenCalledOnce()
    expect(schedule).not.toHaveBeenCalled()
  })

  it('waits before reloading a page that failed again right after a reload', () => {
    const second = page()
    const schedule = scheduler()

    reloadAfterChunkError(page(), sessionStorage, 1_000_000, schedule)
    reloadAfterChunkError(second, sessionStorage, 1_020_000, schedule)

    expect(second.reload).not.toHaveBeenCalled()
    expect(schedule).toHaveBeenCalledWith(expect.any(Function), 5000)

    schedule.mock.calls[0]?.[0]()

    expect(second.reload).toHaveBeenCalledOnce()
  })

  it('keeps retrying a page that keeps failing, with a growing wait', () => {
    const schedule = scheduler()
    let now = 1_000_000

    for (let attempt = 0; attempt < 4; attempt += 1) {
      reloadAfterChunkError(page(), sessionStorage, now, schedule)
      now += (schedule.mock.calls.at(-1)?.[1] ?? 0) + 2000
    }

    expect(schedule.mock.calls.map(([, delayMs]) => delayMs)).toStrictEqual([5000, 10_000, 20_000])
  })

  it('reloads at once again after ten quiet minutes', () => {
    const later = page()
    const schedule = scheduler()

    reloadAfterChunkError(page(), sessionStorage, 1_000_000, schedule)
    reloadAfterChunkError(later, sessionStorage, 1_000_000 + 10 * 60_000, schedule)

    expect(later.reload).toHaveBeenCalledOnce()
    expect(schedule).not.toHaveBeenCalled()
  })
})

const recovering = () => isRecoveringFromChunkError(() => sessionStorage, 1_000_000)
const blocked = () => {
  throw new DOMException('Denied', 'SecurityError')
}

describe(isRecoveringFromChunkError, () => {
  it('stops counting as recovery once reloading has failed three times', () => {
    sessionStorage.clear()
    expect(recovering()).toBeTruthy()
    for (let attempt = 0; attempt < 3; attempt += 1) {
      expect(recovering()).toBeTruthy()
      reloadAfterChunkError(page(), sessionStorage, 1_000_000, scheduler())
    }
    expect(recovering()).toBeFalsy()
  })

  it('reports at once when the page cannot reload itself', () => {
    expect(isRecoveringFromChunkError(blocked, 1_000_000)).toBeFalsy()
  })
})

describe(chunkReloadDelay, () => {
  it('caps the wait at five minutes', () => {
    expect(chunkReloadDelay(0)).toBe(0)
    expect(chunkReloadDelay(1)).toBe(5000)
    expect(chunkReloadDelay(20)).toBe(5 * 60_000)
  })
})

describe(isChunkLoadError, () => {
  it('recognises a failed dynamic import in each browser', () => {
    const chromium = new TypeError('Failed to fetch dynamically imported module: /chunks/a.js')

    expect(isChunkLoadError(chromium)).toBeTruthy()
    expect(
      isChunkLoadError(new TypeError('error loading dynamically imported module')),
    ).toBeTruthy()
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBeTruthy()
  })

  it('ignores other rejections', () => {
    expect(isChunkLoadError(new Error('Network request failed'))).toBeFalsy()
    expect(isChunkLoadError()).toBeFalsy()
  })
})
