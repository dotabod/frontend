import { render, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Navigation } from '@/__tests__/utils/navigation'
import OverlayUserPage from '@/app/(overlay)/overlay/[userId]/overlay-page'
import { OverlayProviders } from '@/components/app-providers'

const socket = await import('@/lib/hooks/use-socket')

const openOverlay = (response: () => Response) => {
  const request = vi.fn<(url: string) => Promise<Response>>(async () => {
    await Promise.resolve()
    return response()
  })
  vi.stubGlobal('fetch', request)
  const view = render(
    <Navigation params={{ userId: 'made-up-id' }} pathname='/overlay/made-up-id'>
      <SWRConfig value={{ provider: () => new Map() }}>
        <OverlayProviders>
          <OverlayUserPage />
        </OverlayProviders>
      </SWRConfig>
    </Navigation>,
  )
  return { ...view, request }
}

const pageStyles = () =>
  [...document.querySelectorAll('style')].flatMap((style) => {
    const text = style.textContent.replaceAll(/\s+/gu, ' ').trim()
    return text.startsWith('html, body {') ? [text] : []
  })

describe('public OBS overlay', () => {
  beforeEach(() => {
    vi.spyOn(socket, 'useSocket').mockReturnValue()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('loads settings by overlay ID without asking for a session', async () => {
    const { request, unmount } = openOverlay(() =>
      Response.json({ settings: [], stream_online: true, subscription: null }),
    )

    await waitFor(() => {
      expect(request).toHaveBeenCalledWith('/api/settings?id=made-up-id')
    })
    expect(request.mock.calls).toStrictEqual([['/api/settings?id=made-up-id']])
    expect(vi.mocked(socket.useSocket).mock.lastCall?.[0].userId).toBe('made-up-id')
    expect(pageStyles()).toStrictEqual(['html, body { overflow: hidden; }'])
    unmount()
    expect(pageStyles()).toStrictEqual([])
  })

  it('stays transparent and unindexed while the overlay URL is invalid', async () => {
    const { findByText, unmount } = openOverlay(() => Response.json({}, { status: 404 }))

    await findByText('Invalid Dotabod overlay URL. Please check your OBS settings.')
    expect(pageStyles()).toStrictEqual([
      'html, body { overflow: hidden; background-color: transparent; }',
    ])
    expect(document.title).toBe('Dotabod | Invalid Overlay URL')
    expect(document.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
    unmount()
    expect(pageStyles()).toStrictEqual([])
    expect(document.querySelector('meta[name="robots"]')).toBeNull()
  })
})
