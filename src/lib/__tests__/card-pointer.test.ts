import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { cancelCardMove, moveCard } from '@/lib/card-pointer'

const mountCard = () => {
  const card = document.createElement('article')
  document.body.append(card)
  const rect = new DOMRect(20, 30, 300, 180)
  const read = vi.spyOn(card, 'getBoundingClientRect').mockReturnValue(rect)
  const paint = vi.fn<Parameters<typeof moveCard>[1]>()
  const sample = (clientX: number) => {
    moveCard({ clientX, clientY: 60, currentTarget: card }, paint)
  }
  return { card, paint, read, rect, sample }
}

describe(moveCard, () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    document.body.replaceChildren()
  })

  it('reads geometry once per frame and paints the latest pointer coordinates', () => {
    const { card, paint, read, rect, sample } = mountCard()
    for (let i = 1; i <= 100; i += 1) {
      sample(i)
    }
    expect(read).not.toHaveBeenCalled()
    vi.advanceTimersToNextFrame()
    expect(read).toHaveBeenCalledOnce()
    expect(paint).toHaveBeenCalledExactlyOnceWith(card, 80, 30, rect)
    sample(120)
    vi.advanceTimersToNextFrame()
    expect(paint).toHaveBeenLastCalledWith(card, 100, 30, rect)
  })

  it('cancels pending work on leave without blocking a later entry', () => {
    const { card, read, sample } = mountCard()
    sample(32)
    cancelCardMove(card)
    vi.advanceTimersToNextFrame()
    expect(read).not.toHaveBeenCalled()
    sample(36)
    vi.advanceTimersToNextFrame()
    expect(read).toHaveBeenCalledOnce()
  })

  it('skips detached cards and hidden surfaces', () => {
    const first = mountCard()
    const second = mountCard()
    first.sample(10)
    second.sample(85)
    first.card.remove()
    second.read.mockReturnValue(new DOMRect())
    vi.advanceTimersToNextFrame()
    expect(first.read).not.toHaveBeenCalled()
    expect(second.paint).not.toHaveBeenCalled()
  })
})
