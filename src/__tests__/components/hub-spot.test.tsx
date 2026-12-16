import { render, waitFor } from '@testing-library/react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import HubSpot from '@/components/hub-spot'

vi.mock('next/script', () => ({
  default: ({ src, id }: { src?: string; id?: string }) => (
    // oxlint-disable-next-line nextjs/no-sync-scripts -- mocking next/script for tests
    <script data-testid='hs-script' id={id} src={src} />
  ),
}))
vi.mock('next/router', () => ({ useRouter: vi.fn() }))
vi.mock('next-auth/react', () => ({ useSession: vi.fn() }))

const anyVal = (v: unknown) => v as any

const widget = {
  close: vi.fn(),
  load: vi.fn(),
  open: vi.fn(),
  refresh: vi.fn(),
  remove: vi.fn(),
}
const conversations = { clear: vi.fn(), widget }

describe('HubSpot component', () => {
  beforeEach(() => {
    vi.stubGlobal('location', new URL('https://example.com/dashboard'))
    vi.mocked(useRouter).mockReturnValue(anyVal({ pathname: '/dashboard' }))
    vi.mocked(useSession).mockReturnValue(anyVal({ data: null, status: 'unauthenticated' }))
    window._hsq = []
    window.hsConversationsOnReady = []
    window.hsConversationsSettings = undefined
    window.HubSpotConversations = anyVal(conversations)
    vi.stubGlobal('fetch', vi.fn())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('skips the script and identity request over HTTP, even on localhost', () => {
    vi.stubGlobal('location', new URL('http://localhost:3000/dashboard'))
    vi.mocked(useSession).mockReturnValue({
      data: {
        expires: '1',
        user: {
          email: 'gamer@example.com',
          id: 'test',
          image: '',
          isImpersonating: false,
          locale: 'en',
          name: 'Cool Gamer',
          scope: '',
          twitchId: '123',
        },
      },
      status: 'authenticated',
      update: vi.fn(),
    })
    const { container } = render(<HubSpot />)
    expect(container).toBeEmptyDOMElement()
    expect(window.hsConversationsSettings).toBeUndefined()
    expect(widget.load).not.toHaveBeenCalled()
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('renders nothing and never touches HubSpot on /overlay/[userId]', () => {
    vi.mocked(useRouter).mockReturnValue(anyVal({ pathname: '/overlay/[userId]' }))
    const { container } = render(<HubSpot />)
    expect(container).toBeEmptyDOMElement()
    expect(widget.load).not.toHaveBeenCalled()
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('does not load while the session is still loading', () => {
    vi.mocked(useSession).mockReturnValue(anyVal({ data: null, status: 'loading' }))
    render(<HubSpot />)
    expect(widget.load).not.toHaveBeenCalled()
  })

  it('loads the widget without identification for anonymous visitors', () => {
    const { getByTestId } = render(<HubSpot />)
    expect(getByTestId('hs-script')).toHaveAttribute(
      'src',
      'https://js-na1.hs-scripts.com/39771134.js',
    )
    expect(widget.load).toHaveBeenCalledOnce()
    expect(window.hsConversationsSettings).toStrictEqual({ loadImmediately: false })
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('sets identification before loading for an authenticated visitor', async () => {
    vi.mocked(useSession).mockReturnValue(
      anyVal({
        data: { user: { email: 'gamer@example.com', name: 'Cool Gamer' } },
        status: 'authenticated',
      }),
    )
    global.fetch = vi.fn().mockResolvedValue(
      anyVal({
        json: async () => ({ email: 'gamer@example.com', token: 'vtok' }),
        ok: true,
        status: 200,
      }),
    )

    render(<HubSpot />)

    await waitFor(() => {
      expect(widget.load).toHaveBeenCalledOnce()
    })
    expect(window.hsConversationsSettings).toStrictEqual({
      identificationEmail: 'gamer@example.com',
      identificationToken: 'vtok',
      loadImmediately: false,
    })
    expect(window._hsq).toContainEqual([
      'identify',
      { email: 'gamer@example.com', name: 'Cool Gamer' },
    ])
    expect(window._hsq).toContainEqual(['trackPageView'])
  })

  it('loads unidentified on a 204 response without parsing an empty body', async () => {
    vi.mocked(useSession).mockReturnValue(
      anyVal({
        data: { user: { email: 'gamer@example.com', name: 'Cool Gamer' } },
        status: 'authenticated',
      }),
    )
    const json = vi.fn()
    global.fetch = vi.fn().mockResolvedValue(anyVal({ json, ok: true, status: 204 }))

    render(<HubSpot />)

    await waitFor(() => {
      expect(widget.load).toHaveBeenCalledOnce()
    })
    expect(json).not.toHaveBeenCalled()
    expect(window.hsConversationsSettings).toStrictEqual({ loadImmediately: false })
  })
})
