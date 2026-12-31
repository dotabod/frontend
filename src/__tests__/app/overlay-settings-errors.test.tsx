import { setTimeout as delay } from 'node:timers/promises'

import { render, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Navigation } from '@/__tests__/utils/navigation'

// A fresh copy of the modules is what a reload gives the page.
const openPage = async (page: 'overlay' | 'widget', response: () => Response) => {
  vi.resetModules()
  const [providers, overlay, widget, socket] = await Promise.all([
    import('@/components/app-providers'),
    import('@/app/(overlay)/overlay/[userId]/overlay-page'),
    import('@/app/(widget)/overlay/[userId]/widget/widget-page'),
    import('@/lib/hooks/use-socket'),
  ])
  vi.spyOn(socket, 'useSocket').mockReturnValue()
  const request = vi.fn<(url: string) => Promise<Response>>(async () => {
    await Promise.resolve()
    return response()
  })
  vi.stubGlobal('fetch', request)
  const Page = page === 'overlay' ? overlay.default : widget.default
  const view = render(
    <Navigation params={{ userId: 'made-up-id' }} pathname='/overlay/made-up-id'>
      <SWRConfig value={{ provider: () => new Map() }}>
        <providers.OverlayProviders>
          <Page />
        </providers.OverlayProviders>
      </SWRConfig>
    </Navigation>,
  )
  return { ...view, request }
}

describe.each(['overlay', 'widget'] as const)('the %s without its settings', (page) => {
  const reload = vi.fn<() => void>()

  beforeEach(() => {
    sessionStorage.clear()
    vi.stubEnv('NEXT_PUBLIC_GSI_WEBSOCKET_URL', 'http://127.0.0.1:9')
    vi.spyOn(window.location, 'reload').mockImplementation(reload)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('reloads when the server cannot read the settings', async () => {
    const { unmount } = await openPage(page, () => new Response(null, { status: 500 }))

    await waitFor(() => {
      expect(reload).toHaveBeenCalledOnce()
    })
    // The widget would otherwise show a made-up empty record.
    expect(document.querySelector('#ingame-wl-mmr-card')).toBeNull()
    unmount()
  })

  it.each([
    ['the settings load', () => Response.json({ settings: [], subscription: null })],
    ['the overlay URL is wrong', () => Response.json({}, { status: 404 })],
    ['something in front of the site fails', () => new Response(null, { status: 502 })],
  ])('stays put when %s', async (_name, response) => {
    const { request, unmount } = await openPage(page, response)

    await waitFor(() => {
      expect(request).toHaveBeenCalledWith('/api/settings?id=made-up-id')
    })
    // Long enough for SWR to hand the response to the page.
    await delay(50)

    expect(reload).not.toHaveBeenCalled()
    unmount()
  })
})
