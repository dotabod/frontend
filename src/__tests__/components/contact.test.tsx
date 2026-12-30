// @vitest-environment-options {"settings":{"disableJavaScriptFileLoading":true,"handleDisabledFileLoadingAsSuccess":true}}
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { message } from 'antd'
import axios from 'axios'
import { SessionContext } from 'next-auth/react'
import type { SessionContextValue } from 'next-auth/react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createMockSession } from '@/__tests__/utils/mock-factories'
import { Navigation } from '@/__tests__/utils/navigation'
import ContactPage from '@/app/(site)/(default)/contact/contact-page'
import HomepageShell from '@/components/Homepage/homepage-shell'
import { SubscriptionContext } from '@/hooks/use-subscription'

const subscription = { isLoading: false, isSubscribed: false, subscription: null }
const guest: SessionContextValue = {
  data: null,
  status: 'unauthenticated',
  update: vi.fn<SessionContextValue['update']>(),
}
const page = (session: SessionContextValue = guest) => (
  <Navigation pathname='/contact'>
    <SessionContext.Provider value={session}>
      <SubscriptionContext.Provider value={subscription}>
        <SWRConfig value={{ provider: () => new Map(), revalidateOnMount: false }}>
          <HomepageShell>
            <ContactPage />
          </HomepageShell>
        </SWRConfig>
      </SubscriptionContext.Provider>
    </SessionContext.Provider>
  </Navigation>
)
const emailInput = () => screen.getByLabelText('Email')
const messageInput = () => screen.getByLabelText('Message')

describe(ContactPage, () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(new Error('Unexpected request')))
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('fills the session email when it arrives without discarding the message draft', () => {
    const { rerender } = render(page({ ...guest, data: null, status: 'loading' }))
    fireEvent.change(messageInput(), { target: { value: 'Draft support request' } })
    const session = createMockSession()
    rerender(page(session))
    expect(emailInput()).toHaveValue(session.data.user.email)
    expect(messageInput()).toHaveValue('Draft support request')
  })

  it('opens live chat on request, without cookie consent', async () => {
    vi.stubGlobal('location', new URL('https://example.com/contact'))
    vi.stubGlobal('hsConversationsOnReady', [])
    const open = vi.fn<HubSpotConversationsWidget['open']>()
    const widget = {
      load: vi.fn<HubSpotConversationsWidget['load']>(),
      open,
      status: () => ({ loaded: true }),
    }
    vi.stubGlobal('HubSpotConversations', { widget })
    render(page())
    expect(widget.load).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Live chat/u }))
    await waitFor(() => {
      expect(open).toHaveBeenCalledOnce()
    })
    expect(widget.load).toHaveBeenCalledOnce()
    document.querySelector('#hubspot-messages-loader')?.remove()
  })

  it('requires at least two words before sending and clears a successful message', async () => {
    const post = vi.spyOn(axios, 'post').mockResolvedValue({})
    vi.spyOn(message, 'success').mockImplementation(vi.fn<typeof message.success>())
    render(page())
    const email = 'visitor@example.com'
    const text =
      'Could you help me understand which settings to use for the overlay during my stream?'
    fireEvent.change(emailInput(), { target: { value: email } })
    fireEvent.change(messageInput(), { target: { value: 'x'.repeat(90) } })
    const send = screen.getByRole('button', { name: 'Send message' })
    fireEvent.click(send)

    const validation = await screen.findByText('Message must contain at least 2 words')
    expect(validation).toBeInTheDocument()
    expect(post).not.toHaveBeenCalled()
    fireEvent.change(messageInput(), { target: { value: text } })
    fireEvent.click(send)
    await waitFor(() => {
      expect(post).toHaveBeenCalledWith(
        expect.stringContaining('https://api.hsforms.com/submissions/'),
        expect.objectContaining({
          fields: [
            { name: 'email', value: email },
            { name: 'TICKET.subject', value: 'Contact Us' },
            { name: 'TICKET.content', value: text },
          ],
        }),
      )
    })
    expect(messageInput()).toHaveValue('')
  })
})
