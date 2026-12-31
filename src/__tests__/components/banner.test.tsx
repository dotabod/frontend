import { runInNewContext } from 'node:vm'

import { act, fireEvent, render, screen } from '@testing-library/react'
import { Profiler } from 'react'
import type { ReactElement } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import Banner from '@/components/banner'

const dismissedKey = 'dotabod-banner-dismissed-slug'
const releaseId = 'whats-new:server-headroom'
const freshPost = {
  date: '2026-09-27T08:00:00Z',
  slug: 'crypto-payments-launch',
  title: 'Pay with crypto',
}

const blocked = (): never => {
  throw new DOMException('Storage denied', 'SecurityError')
}

// Puts the server's HTML in the page and runs its inline script, as a browser does.
const serve = (element: ReactElement) => {
  const container = document.createElement('div')
  container.innerHTML = renderToString(element)
  document.body.append(container)
  const currentScript = container.querySelector('script')
  // oxlint-disable-next-line sonarjs/code-eval -- Runs the inline script the server rendered.
  runInNewContext(currentScript?.textContent ?? '', {
    Date,
    document: { currentScript },
    localStorage,
  })
  return { aside: () => container.querySelector('aside'), container }
}

const banner = (
  post: typeof freshPost | null = null,
  path: '/dashboard/whats-new' | '/whats-new' = '/whats-new',
) => <Banner latestPost={post} whatsNewPath={path} />

describe(Banner, () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-09-27T12:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    localStorage.removeItem(dismissedKey)
  })

  it("promotes the newest What's New entry when there is no fresher blog post", () => {
    render(banner(null, '/dashboard/whats-new'))

    expect(screen.getByText(/New in Dotabod/u)).toBeInTheDocument()
    expect(screen.getByText(/More headroom on Dotabod's servers/u)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /See what's new/u })).toHaveAttribute(
      'href',
      '/dashboard/whats-new#server-headroom',
    )
  })

  it('keeps the announcement layout and link styling', () => {
    render(banner())

    const aside = screen.getByRole('complementary', { name: 'Latest Dotabod update' })
    expect(aside).toHaveClass('overflow-hidden', 'bg-gray-800', 'px-6')
    expect(aside.querySelectorAll('.blur-2xl')).toHaveLength(2)
    expect(screen.getByRole('link', { name: /See what's new/u })).toHaveClass('text-teal-300')
  })

  it('uses the public changelog path outside the dashboard', () => {
    render(banner())

    expect(screen.getByRole('link', { name: /See what's new/u })).toHaveAttribute(
      'href',
      '/whats-new#server-headroom',
    )
  })

  it('keeps a newer fresh blog post as the announcement', () => {
    localStorage.setItem(dismissedKey, releaseId)
    render(banner(freshPost))

    expect(screen.getByText(/Fresh on the blog/u)).toBeInTheDocument()
    expect(screen.getByText(/Pay with crypto/u)).toBeInTheDocument()
    expect(screen.getByText('Read it').closest('a')).toHaveAttribute(
      'href',
      '/blog/crypto-payments-launch',
    )
  })

  it('hides the banner when the dismiss button is clicked and stores the release ID', () => {
    render(banner())

    const setItem = vi.spyOn(localStorage, 'setItem')
    const dismissButton = screen.getByRole('button')
    expect(dismissButton).toBeInTheDocument()

    fireEvent.click(dismissButton)

    expect(screen.queryByText(/New in Dotabod/u)).not.toBeInTheDocument()
    expect(setItem).toHaveBeenCalledWith(dismissedKey, releaseId)
    expect(localStorage.getItem(dismissedKey)).toBe(releaseId)
  })

  it('reads a stored dismissal in the first client render', () => {
    localStorage.setItem(dismissedKey, releaseId)
    const onRender = vi.fn<React.ProfilerOnRenderCallback>()
    render(
      <Profiler id='announcement' onRender={onRender}>
        {banner()}
      </Profiler>,
    )

    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
    expect(onRender).toHaveBeenCalledOnce()
  })

  it('updates other mounted banners in the same tab after dismissal', () => {
    render(banner())
    render(banner())
    const [dismiss] = screen.getAllByRole('button')
    fireEvent.click(dismiss)
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  })

  it('reacts to dismissals and clearing storage from another tab', () => {
    render(banner())
    localStorage.setItem(dismissedKey, releaseId)
    fireEvent(window, new StorageEvent('storage', { key: dismissedKey, newValue: releaseId }))
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()

    localStorage.removeItem(dismissedKey)
    fireEvent(window, new StorageEvent('storage', { key: null }))
    expect(screen.getByRole('complementary')).toBeInTheDocument()
  })

  it('keeps dismissal working in this document if storage is blocked', () => {
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked })
    render(banner())
    fireEvent.click(screen.getByRole('button'))
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()

    vi.unstubAllGlobals()
    fireEvent(window, new StorageEvent('storage', { key: null }))
    expect(screen.getByRole('complementary')).toBeInTheDocument()
  })

  it('does not promote a future blog post or an expired release', () => {
    vi.setSystemTime(new Date('2026-10-12T12:00:00Z'))
    render(banner({ ...freshPost, date: '2026-10-13T08:00:00Z' }))
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  })

  it.each([
    { hidden: false, name: 'a fresh release', now: '2026-09-28T00:00:00Z', stored: null },
    { hidden: true, name: 'a dismissed release', now: '2026-09-28T00:00:00Z', stored: releaseId },
    { hidden: true, name: 'an expired release', now: '2026-11-01T00:00:00Z', stored: null },
  ])('draws $name the same before and after React takes over', async ({ hidden, now, stored }) => {
    vi.setSystemTime(new Date(now))
    if (stored !== null) {
      localStorage.setItem(dismissedKey, stored)
    }
    const { aside, container } = serve(banner())
    expect(aside()?.hidden).toBe(hidden)

    const onRecoverableError = vi.fn<() => void>()
    const root = await act(async () => {
      const hydrated = hydrateRoot(container, banner(), { onRecoverableError })
      await Promise.resolve()
      return hydrated
    })

    expect(onRecoverableError).not.toHaveBeenCalled()
    expect(aside() === null).toBe(hidden)
    expect(container.querySelector('script')).toBeNull()
    act(() => {
      root.unmount()
    })
    container.remove()
  })
})
