import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { StreamerSummary } from '../streamer-card'
import { StreamersDirectory } from '../streamers-directory'

const streamer: StreamerSummary = {
  displayName: null,
  followers: null,
  image: null,
  isLive: false,
  lastMatchLabel: '3h ago',
  mmr: 1200,
  name: 'guardian',
  standing: null,
  tier: 'guardian',
}

const profiles = (tier: string) =>
  within(screen.getByRole('region', { name: tier }))
    .getAllByRole('link', { name: /^(?!Watch)/u })
    .map((link) => link.textContent)

const renderDirectory = async () => {
  const cards = await import('../streamer-card')
  const renderCard = vi.spyOn(cards, 'StreamerCard')
  const sizes = vi.spyOn(globalThis, 'ResizeObserver')
  const { unmount } = render(
    <StreamersDirectory
      live={[{ ...streamer, isLive: true, name: 'online' }]}
      roster={[streamer, { ...streamer, mmr: 0, name: 'new', tier: 'unranked' }]}
    />,
  )
  // Next links also observe visibility during mount. The rank spy starts after the first size.
  const intersections = vi.spyOn(globalThis, 'IntersectionObserver')
  const section = screen.getByRole('region', { name: 'Uncalibrated' })
  const resize = (blockSize: number, inlineSize = 320) => {
    act(() => {
      sizes.mock.calls[0][0](
        [
          {
            borderBoxSize: [{ blockSize, inlineSize }],
            contentBoxSize: [],
            contentRect: new DOMRect(0, 0, inlineSize - 32, blockSize - 21),
            devicePixelContentBoxSize: [],
            target: screen.getByRole('navigation'),
          },
        ],
        sizes.mock.instances[0],
      )
    })
  }
  const intersect = (target: Element, isIntersecting: boolean) => {
    const rect = new DOMRect()
    act(() => {
      intersections.mock.calls[0][0](
        [
          {
            boundingClientRect: rect,
            intersectionRatio: isIntersecting ? 1 : 0,
            intersectionRect: rect,
            isIntersecting,
            rootBounds: null,
            target,
            time: 0,
          },
        ],
        intersections.mock.instances[0],
      )
    })
  }
  return { intersect, intersections, renderCard, resize, section, unmount }
}

describe(StreamersDirectory, () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('uses the sticky border box and rebuilds the scroll spy only when the height changes', async () => {
    const { resize, intersections, section, unmount } = await renderDirectory()
    const heights = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
    resize(83)
    const initial = vi.spyOn(intersections.mock.instances[0], 'disconnect')
    resize(83, 340)
    expect(heights).not.toHaveBeenCalled()
    expect(section).toHaveStyle({ scrollMarginTop: '99px' })
    expect(intersections).toHaveBeenCalledExactlyOnceWith(expect.any(Function), {
      rootMargin: '-91px 0px -65% 0px',
      threshold: 0,
    })
    resize(56, 900)
    expect(section).toHaveStyle({ scrollMarginTop: '72px' })
    const current = vi.spyOn(intersections.mock.instances[1], 'disconnect')
    unmount()
    expect([initial.mock.calls.length, current.mock.calls.length]).toStrictEqual([1, 1])
  })

  it('tracks the top visible section and jumps to the selected rank without rendering cards again', async () => {
    const { resize, intersect, renderCard, section } = await renderDirectory()
    const jump = vi.spyOn(section, 'scrollIntoView')
    const [, guardian] = screen.getAllByRole('region', { name: 'Guardian' })
    const chip = screen.getByRole('button', { name: /Uncalibrated/u })
    expect(renderCard).toHaveBeenCalledTimes(3)
    resize(83)
    intersect(guardian, true)
    intersect(section, true)
    expect(chip).not.toHaveAttribute('aria-current')
    intersect(guardian, false)
    expect(chip).toHaveAttribute('aria-current', 'true')
    fireEvent.click(chip)
    expect(jump).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
    expect(renderCard).toHaveBeenCalledTimes(3)
  })

  it('reorders the cards without rendering them again and keeps Immortals in leaderboard order', async () => {
    const cards = await import('../streamer-card')
    const renderCard = vi.spyOn(cards, 'StreamerCard')
    const immortal: StreamerSummary = {
      ...streamer,
      mmr: 8200,
      name: 'second',
      standing: 2,
      tier: 'immortal',
    }
    const roster = [
      streamer,
      { ...streamer, followers: 55, mmr: 1150, name: 'popular' },
      immortal,
      { ...immortal, mmr: 8400, name: 'first', standing: 1 },
    ]
    render(<StreamersDirectory live={[]} roster={roster} />)
    expect(profiles('Guardian')).toStrictEqual(['guardian', 'popular'])
    const [sort] = screen.getAllByRole('combobox')
    fireEvent.mouseDown(sort)
    fireEvent.click(await screen.findByText('Most followers'))
    expect(profiles('Guardian')).toStrictEqual(['popular', 'guardian'])
    expect(profiles('Immortal')).toStrictEqual(['first', 'second'])
    expect(renderCard).toHaveBeenCalledTimes(4)
  })
})
