import { MantineProvider } from '@mantine/core'
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { PollOverlays } from '@/components/Overlay/poll-overlays'

const renderPrediction = (endDate: string) => {
  const setBetData = vi.fn<() => void>()
  const setPollData = vi.fn<() => void>()
  const prediction = (totalVotes: number) => (
    <PollOverlays
      pollData={null}
      betData={{
        endDate,
        outcomes: [{ channelPoints: 10 * totalVotes, title: 'Radiant', totalVotes }],
        title: 'Prediction',
      }}
      radiantWinChance={null}
      setPollData={setPollData}
      setBetData={setBetData}
    />
  )
  const { rerender } = render(prediction(1), { wrapper: MantineProvider })
  return {
    setBetData,
    updateVotes: (votes: number) => {
      rerender(prediction(votes))
    },
  }
}

const advance = (milliseconds: number) => {
  act(() => {
    vi.advanceTimersByTime(milliseconds)
  })
}

describe(PollOverlays, () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-05-23T12:00:00.000Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders the remaining time from an ISO bet end date', () => {
    renderPrediction('2026-05-23T12:05:00.000Z')
    expect(screen.getByText('05:00')).toBeInTheDocument()
  })

  it('keeps the overlay mounted past 30s when the bet end date is later', () => {
    const { setBetData } = renderPrediction('2026-05-23T12:05:00.000Z')
    advance(35_000)
    expect(screen.getByText('04:25')).toBeInTheDocument()
    expect(setBetData).not.toHaveBeenCalled()
  })

  it('keeps the same deadline across streamed progress updates', () => {
    const { setBetData, updateVotes } = renderPrediction('2026-05-23T12:05:00.000Z')
    advance(20_000)
    updateVotes(5)
    advance(20_000)
    updateVotes(9)
    advance(20_000)
    expect(screen.getByText('04:00')).toBeInTheDocument()
    expect(screen.getByText('Radiant 100% (9)')).toBeInTheDocument()
    expect(setBetData).not.toHaveBeenCalled()
  })

  it('clears the bet exactly once when the countdown finishes', () => {
    const { setBetData } = renderPrediction('2026-05-23T12:01:00.000Z')
    advance(60_000)
    expect(setBetData).toHaveBeenCalledExactlyOnceWith(null)
  })
})
