import { renderHook } from '@testing-library/react'
import type { App } from 'antd'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useStreamOfflineNotification } from '@/lib/hooks/use-stream-offline-notification'

type Notification = ReturnType<typeof App.useApp>['notification']

const renderOffline = () => {
  const notification = {
    destroy: vi.fn<Notification['destroy']>(),
    error: vi.fn<Notification['error']>(),
    info: vi.fn<Notification['info']>(),
    open: vi.fn<Notification['open']>(),
    success: vi.fn<Notification['success']>(),
    warning: vi.fn<Notification['warning']>(),
  } satisfies Notification
  const refreshSettings = vi.fn<() => void>()
  const hook = renderHook(
    ({ online, refresh }) => {
      useStreamOfflineNotification(online, notification, refresh)
    },
    { initialProps: { online: false, refresh: refreshSettings } },
  )
  return { ...hook, notification, refreshSettings }
}

describe(useStreamOfflineNotification, () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('opens a persistent notification and periodically refreshes settings while offline', () => {
    const { notification, refreshSettings } = renderOffline()

    expect(notification.open).toHaveBeenCalledWith(
      expect.objectContaining({
        duration: 0,
        key: 'stream-offline',
        title: 'Twitch stream is offline',
        placement: 'bottomLeft',
        type: 'error',
      }),
    )
    expect(vi.getTimerCount()).toBe(1)

    vi.advanceTimersByTime(119_000)
    expect(refreshSettings).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(refreshSettings).toHaveBeenCalledOnce()
  })

  it('stops refreshing and destroys the notification when settings say the stream is online', () => {
    const { rerender, notification, refreshSettings } = renderOffline()
    vi.advanceTimersByTime(119_000)
    rerender({ online: true, refresh: refreshSettings })
    vi.advanceTimersByTime(240_000)

    expect(notification.destroy).toHaveBeenCalledWith('stream-offline')
    expect(refreshSettings).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('uses the latest refresh callback without restarting the interval or reopening the alert', () => {
    const { rerender, notification, refreshSettings, unmount } = renderOffline()
    vi.advanceTimersByTime(80_000)
    const refresh = vi.fn<() => void>()
    rerender({ online: false, refresh })
    vi.advanceTimersByTime(40_000)

    expect(notification.open).toHaveBeenCalledOnce()
    expect(refreshSettings).not.toHaveBeenCalled()
    expect(refresh).toHaveBeenCalledOnce()
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
