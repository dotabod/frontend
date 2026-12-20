import { act, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { InGameOutsideCenterV2, InGameV2 } from '../in-game-v-2'
import { OverlayV2 } from '../pick-blocker-v-2'
import { OverlayViewport } from '../viewport'

describe(OverlayViewport, () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('does not read layout from any of the eight in-game canvases on mount or resize', () => {
    vi.useFakeTimers()
    const widths = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get')
    const heights = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get')

    render(
      <OverlayViewport>
        <OverlayV2>Polls</OverlayV2>
        <InGameOutsideCenterV2>Chat</InGameOutsideCenterV2>
        <InGameV2>Players</InGameV2>
        <InGameOutsideCenterV2>Spectator</InGameOutsideCenterV2>
        <InGameOutsideCenterV2>Roshan</InGameOutsideCenterV2>
        <InGameOutsideCenterV2>Aegis</InGameOutsideCenterV2>
        <InGameOutsideCenterV2>Minimap</InGameOutsideCenterV2>
        <InGameOutsideCenterV2>Rank</InGameOutsideCenterV2>
      </OverlayViewport>,
    )

    act(() => {
      for (let frame = 0; frame < 60; frame += 1) {
        vi.stubGlobal('innerWidth', 1300 + frame)
        window.dispatchEvent(new Event('resize'))
        vi.advanceTimersToNextFrame()
      }
    })
    expect([widths.mock.calls.length, heights.mock.calls.length]).toStrictEqual([0, 0])
  })

  it('fits the HUD and updates the ultrawide edges without rendering child layers again', () => {
    vi.useFakeTimers()
    vi.stubGlobal('innerWidth', 1280)
    vi.stubGlobal('innerHeight', 720)
    const Layer = vi.fn<() => React.ReactNode>(() => <div>Game</div>)
    const { container, unmount } = render(
      <OverlayViewport>
        <Layer />
      </OverlayViewport>,
    )
    const viewport = container.firstElementChild
    expect(viewport).toHaveStyle({ '--overlay-scale': String(2 / 3), '--overlay-width': '1920px' })

    act(() => {
      vi.stubGlobal('innerWidth', 3440)
      vi.stubGlobal('innerHeight', 1440)
      window.dispatchEvent(new Event('resize'))
      vi.advanceTimersToNextFrame()
    })
    expect(viewport).toHaveStyle({ '--overlay-scale': String(4 / 3), '--overlay-width': '2580px' })
    expect(Layer).toHaveBeenCalledOnce()

    window.dispatchEvent(new Event('resize'))
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
