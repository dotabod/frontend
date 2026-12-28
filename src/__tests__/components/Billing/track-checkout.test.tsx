import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as consent from '@/lib/cookie-manager'
import { trackCheckout } from '@/lib/track-checkout'

describe(trackCheckout, () => {
  const allowed = vi.spyOn(consent, 'analyticsEnabled')
  const gtag = vi.fn<(command: string, ...args: unknown[]) => void>()

  beforeEach(() => {
    vi.useFakeTimers()
    gtag.mockClear()
    allowed.mockReturnValue(true)
    vi.stubGlobal('gtag', gtag)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('waits for the Google tag, then sends the event once', () => {
    trackCheckout('begin_checkout', { plan_period: 'annual' })
    expect(gtag).not.toHaveBeenCalled()
    vi.stubGlobal('google_tag_manager', {})
    vi.runAllTimers()
    expect(gtag).toHaveBeenCalledExactlyOnceWith('event', 'begin_checkout', {
      plan_period: 'annual',
    })
  })

  it('sends nothing without analytics consent', () => {
    allowed.mockReturnValue(false)
    vi.stubGlobal('google_tag_manager', {})
    trackCheckout('begin_checkout')
    vi.runAllTimers()
    expect(gtag).not.toHaveBeenCalled()
  })

  it('stops waiting when the tag is blocked', () => {
    trackCheckout('view_pricing')
    vi.runAllTimers()
    expect(gtag).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
})
