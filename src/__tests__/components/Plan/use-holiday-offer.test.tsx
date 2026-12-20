import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useHolidayOffer } from '@/components/Plan/use-holiday-offer'
import type { HolidayOffer } from '@/lib/stripe/holiday-offer'

const active: HolidayOffer = {
  code: 'WINTER',
  eligiblePeriods: ['monthly'],
  endsAt: '2026-12-25T00:00:00Z',
  label: 'Winter welcome',
  provider: 'stripe',
  startsAt: '2026-12-01T00:00:00Z',
}

const Wrapper = ({ children }: { children: ReactNode }) => (
  <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>
)

const preview = async (offer: Omit<HolidayOffer, 'provider'> & { provider: string }) => {
  const fetch = vi.fn<typeof window.fetch>().mockResolvedValueOnce(Response.json({ offer }))
  vi.stubGlobal('fetch', fetch)
  const hook = renderHook(
    (userId?: string) => useHolidayOffer({ enabled: true, period: 'monthly', userId }),
    { wrapper: Wrapper },
  )
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0)
  })
  return { ...hook, fetch }
}

describe(useHolidayOffer, () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-24T23:59:59Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('removes a holiday preview exactly when the offer closes without another request', async () => {
    const { result, fetch } = await preview(active)
    expect(result.current.offer).toStrictEqual(active)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(result.current.offer).toBeNull()
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('does not reuse public eligibility when a player signs in', async () => {
    const { result, fetch, rerender } = await preview(active)
    fetch.mockResolvedValueOnce(Response.json({ offer: null }))
    rerender('player')
    expect(result.current.offer).toBeNull()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(result.current.offer).toBeNull()
  })

  it.each([
    { ...active, endsAt: '2026-12-24T23:59:59Z' },
    { ...active, startsAt: '2026-12-25T00:00:00Z' },
    { ...active, provider: 'unknown' },
  ])('ignores invalid or inactive campaigns', async (offer) => {
    const { result } = await preview(offer)
    expect(result.current.offer).toBeNull()
  })
})
