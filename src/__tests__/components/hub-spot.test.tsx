// @vitest-environment-options {"settings":{"disableJavaScriptFileLoading":true,"handleDisabledFileLoadingAsSuccess":true}}
import { act, render, waitFor } from '@testing-library/react'
import Cookies from 'js-cookie'
import { SessionContext } from 'next-auth/react'
import type { SessionContextValue } from 'next-auth/react'
import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createMockRouter, createMockSession } from '@/__tests__/utils/mock-factories'
import HubSpot from '@/components/hub-spot'
import { forgetChatRequest, openSupportChat } from '@/lib/support-chat'

const widget = {
  close: vi.fn<HubSpotConversationsWidget['close']>(),
  load: vi.fn<HubSpotConversationsWidget['load']>(),
  open: vi.fn<HubSpotConversationsWidget['open']>(),
  refresh: vi.fn<HubSpotConversationsWidget['refresh']>(),
  remove: vi.fn<HubSpotConversationsWidget['remove']>(),
  status: vi.fn<HubSpotConversationsWidget['status']>(),
}
const conversations = { clear: vi.fn<HubSpotConversations['clear']>(), widget }
const request = vi.fn<typeof fetch>()
const guest: SessionContextValue = {
  data: null,
  status: 'unauthenticated',
  update: vi.fn<SessionContextValue['update']>(),
}
const visitor = { email: 'gamer@example.com', name: 'Cool Gamer' }
const token = { email: visitor.email, token: 'vtok' }
const signedIn = (user = visitor) => {
  const session = createMockSession()
  return { ...session, data: { ...session.data, user: { ...session.data.user, ...user } } }
}

const router = createMockRouter()
const chat = (session: SessionContextValue = guest, route = router) => (
  <RouterContext.Provider value={route}>
    <SessionContext.Provider value={session}>
      <HubSpot />
    </SessionContext.Provider>
  </RouterContext.Provider>
)

const allow = (choice: { marketing?: boolean; preferences?: boolean }) => {
  Cookies.set(
    'cookieConsent',
    JSON.stringify({
      analytics: false,
      marketing: false,
      necessary: true,
      preferences: false,
      version: 2,
      ...choice,
    }),
  )
}
const chatScript = () => document.querySelector('#hubspot-messages-loader')
const tracker = () => document.querySelector('#hs-script')

describe(HubSpot, () => {
  beforeEach(() => {
    allow({ preferences: true })
    widget.status.mockReturnValue({ loaded: true })
    vi.stubGlobal('location', new URL('https://example.com/dashboard'))
    vi.stubGlobal('_hsq', [])
    vi.stubGlobal('_hsp', [])
    vi.stubGlobal('hsConversationsOnReady', [])
    delete window.hsConversationsSettings
    vi.stubGlobal('HubSpotConversations', conversations)
    vi.stubGlobal('fetch', request)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    act(forgetChatRequest)
    Cookies.remove('cookieConsent')
    chatScript()?.remove()
    tracker()?.remove()
  })

  it('loads nothing from HubSpot before the visitor chooses', () => {
    Cookies.remove('cookieConsent')
    render(chat(signedIn()))
    expect(chatScript()).toBeNull()
    expect(tracker()).toBeNull()
    expect(widget.load).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
  })

  it('loads chat, but no tracking, when a visitor without consent opens it', async () => {
    Cookies.remove('cookieConsent')
    render(chat())
    await act(async () => {
      await expect(openSupportChat()).resolves.toBeTruthy()
    })
    expect(chatScript()).toBeInTheDocument()
    expect(tracker()).toBeNull()
    expect(widget.load).toHaveBeenCalledOnce()
    expect(widget.open).toHaveBeenCalledOnce()
  })

  it('tracks and identifies only with marketing consent, without opening the chat', () => {
    allow({ marketing: true })
    render(chat(signedIn()))
    expect(tracker()).toHaveAttribute('src', 'https://js-na1.hs-scripts.com/39771134.js')
    expect(window._hsq).toStrictEqual([['identify', visitor], ['trackPageView']])
    expect(window.hsConversationsSettings).toStrictEqual({ loadImmediately: false })
    expect(widget.load).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
  })

  it('stops tracking and removes the chat when consent is withdrawn', () => {
    allow({ marketing: true, preferences: true })
    render(chat())
    expect(widget.load).toHaveBeenCalledOnce()
    allow({})
    act(() => {
      window.dispatchEvent(new Event('consentUpdate'))
    })
    expect(window._hsq).toContainEqual(['doNotTrack'])
    expect(widget.remove).toHaveBeenCalledOnce()
  })

  it('skips the script and identity request over HTTP, even on localhost', () => {
    vi.stubGlobal('location', new URL('http://localhost:3000/dashboard'))
    const { container } = render(chat(signedIn()))
    expect(container).toBeEmptyDOMElement()
    expect(chatScript()).toBeNull()
    expect(window.hsConversationsSettings).toBeUndefined()
    expect(widget.load).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
  })

  it('renders nothing and never touches HubSpot on /overlay/[userId]', () => {
    const { container } = render(
      chat(signedIn(), createMockRouter({ pathname: '/overlay/[userId]' })),
    )
    expect(container).toBeEmptyDOMElement()
    expect(chatScript()).toBeNull()
    expect(window.hsConversationsSettings).toBeUndefined()
    expect(widget.load).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
  })

  it('does not load while the session is still loading', () => {
    render(chat({ ...guest, data: null, status: 'loading' }))
    expect(widget.load).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
  })

  it('loads the widget without identification for anonymous visitors', () => {
    render(chat())
    expect(chatScript()).toHaveAttribute('src', 'https://js.usemessages.com/conversations-embed.js')
    expect(tracker()).toBeNull()
    expect(widget.load).toHaveBeenCalledOnce()
    expect(window.hsConversationsSettings).toStrictEqual({ loadImmediately: false })
    expect(request).not.toHaveBeenCalled()
  })

  it('sets identification before loading for an authenticated visitor', async () => {
    request.mockResolvedValue(Response.json(token))
    const settingsOnLoad = vi.fn<(settings?: HubSpotConversationsSettings) => void>()
    widget.load.mockImplementation(() => {
      settingsOnLoad(window.hsConversationsSettings)
    })
    render(chat(signedIn()))

    await waitFor(() => {
      expect(widget.load).toHaveBeenCalledOnce()
    })
    const expected = {
      identificationEmail: visitor.email,
      identificationToken: token.token,
      loadImmediately: false,
    }
    expect(settingsOnLoad).toHaveBeenCalledWith(expected)
    expect(window.hsConversationsSettings).toStrictEqual(expected)
    expect(window._hsq).toHaveLength(0)
  })

  it('loads unidentified on a 204 response without parsing an empty body', async () => {
    const response = new Response(null, { status: 204 })
    const json = vi.spyOn(response, 'json')
    request.mockResolvedValue(response)
    render(chat(signedIn()))

    await waitFor(() => {
      expect(widget.load).toHaveBeenCalledOnce()
    })
    expect(json).not.toHaveBeenCalled()
    expect(window.hsConversationsSettings).toStrictEqual({ loadImmediately: false })
  })

  it('rejects a token for another session and falls back to anonymous chat', async () => {
    request.mockResolvedValue(Response.json({ ...token, email: 'someone-else@example.com' }))
    render(chat(signedIn()))

    await waitFor(() => {
      expect(widget.load).toHaveBeenCalledOnce()
    })
    expect(window._hsq).toHaveLength(0)
    expect(window.hsConversationsSettings).toStrictEqual({ loadImmediately: false })
  })

  it('only sends one request when Strict Mode replays the mount effect', async () => {
    request.mockResolvedValue(Response.json(token))
    render(<StrictMode>{chat(signedIn())}</StrictMode>)
    await waitFor(() => {
      expect(widget.load).toHaveBeenCalledOnce()
    })
    expect(request).toHaveBeenCalledOnce()
  })

  it('uses the latest name without requesting another token for the same account', async () => {
    const pending = Promise.withResolvers<Response>()
    request.mockReturnValue(pending.promise)
    const { rerender } = render(chat(signedIn()))
    await waitFor(() => {
      expect(request).toHaveBeenCalledOnce()
    })
    const renamed = { ...visitor, name: 'Updated name' }
    rerender(chat(signedIn(renamed)))
    pending.resolve(Response.json(token))

    await waitFor(() => {
      expect(widget.load).toHaveBeenCalledOnce()
    })
    expect(request).toHaveBeenCalledOnce()
  })

  it('aborts a superseded request and ignores its response after logout', async () => {
    const pending = Promise.withResolvers<Response>()
    request.mockReturnValue(pending.promise)
    const { rerender } = render(chat(signedIn()))
    await waitFor(() => {
      expect(request).toHaveBeenCalledOnce()
    })
    const signal = request.mock.calls.at(0)?.[1]?.signal
    rerender(chat())

    await act(async () => {
      pending.resolve(Response.json(token))
      await pending.promise
    })
    expect(signal?.aborted).toBeTruthy()
    expect(widget.load).toHaveBeenCalledOnce()
    expect(window._hsq).toHaveLength(0)
    expect(window.hsConversationsSettings).toStrictEqual({ loadImmediately: false })
  })

  it('removes a pending ready callback on unmount, even if the script never loads', () => {
    delete window.HubSpotConversations
    const { unmount } = render(chat())
    expect(window.hsConversationsOnReady).toHaveLength(1)
    const ready = window.hsConversationsOnReady?.at(0)
    unmount()
    expect(window.hsConversationsOnReady).toHaveLength(0)
    vi.stubGlobal('HubSpotConversations', conversations)
    ready?.()
    expect(widget.load).not.toHaveBeenCalled()
  })

  it('clears the authenticated widget and reloads anonymously on logout', async () => {
    request.mockResolvedValue(Response.json(token))
    const { rerender } = render(chat(signedIn()))
    await waitFor(() => {
      expect(widget.load).toHaveBeenCalledOnce()
    })
    rerender(chat())
    expect(conversations.clear).toHaveBeenCalledWith({ resetWidget: true })
    expect(widget.load).toHaveBeenCalledTimes(2)
    expect(window.hsConversationsSettings).toStrictEqual({ loadImmediately: false })
  })
})
