import { act, render, screen } from '@testing-library/react'
import { Profiler } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { RoshCounter } from '../rosh-counter'

describe(RoshCounter, () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('limits timer commits to whole seconds while completing on time', () => {
    vi.useFakeTimers()
    const frames = vi.spyOn(window, 'requestAnimationFrame')
    const commit = vi.fn<() => void>()
    const complete = vi.fn<() => void>()
    render(
      <Profiler id='roshan' onRender={commit}>
        <RoshCounter color='red' count={1} duration={2} onComplete={complete} paused={false} />
      </Profiler>,
    )
    for (let index = 0; index < 130; index += 1) {
      act(() => {
        vi.advanceTimersToNextFrame()
      })
    }
    expect(complete).toHaveBeenCalledOnce()
    expect(commit).toHaveBeenCalledTimes(3)
    expect(frames).not.toHaveBeenCalled()
  })

  it('shows half a ring halfway through and cleans up on unmount', () => {
    vi.useFakeTimers()
    const complete = vi.fn<() => void>()
    const { container, unmount } = render(
      <RoshCounter color='yellow' count={2} duration={4} onComplete={complete} paused={false} />,
    )
    const ring = container.querySelector('circle')
    expect(ring).toHaveAttribute('stroke-dashoffset', '0')
    act(() => {
      vi.advanceTimersByTime(2000)
    })
    expect(ring).toHaveAttribute('stroke-dashoffset', '50')
    unmount()
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(2000)
    expect(complete).not.toHaveBeenCalled()
  })

  it('preserves a partial second over pause and calls the latest completion handler', () => {
    vi.useFakeTimers()
    const first = vi.fn<() => void>()
    const current = vi.fn<() => void>()
    const props = { color: 'red', count: 1, duration: 2 }
    const { rerender } = render(<RoshCounter {...props} onComplete={first} paused={false} />)
    act(() => {
      vi.advanceTimersByTime(450)
    })
    rerender(<RoshCounter {...props} onComplete={first} paused />)
    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(screen.getByText('0:02')).toBeInTheDocument()
    rerender(<RoshCounter {...props} onComplete={current} paused={false} />)
    act(() => {
      vi.advanceTimersByTime(1549)
    })
    expect(screen.getByText('0:01')).toBeInTheDocument()
    expect(current).not.toHaveBeenCalled()
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(current).toHaveBeenCalledOnce()
    expect(first).not.toHaveBeenCalled()
  })
})
