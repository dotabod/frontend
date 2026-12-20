import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { message } from 'antd'
import axios from 'axios'
import { SessionContext } from 'next-auth/react'
import type { SessionContextValue } from 'next-auth/react'
import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createMockRouter, createMockSession } from '@/__tests__/utils/mock-factories'
import { SubscriptionContext } from '@/hooks/use-subscription'
import ContactPage from '@/pages/contact'

const router = createMockRouter({ isReady: false, pathname: '/contact' })
const subscription = { isLoading: false, isSubscribed: false, subscription: null }
const guest: SessionContextValue = {
  data: null,
  status: 'unauthenticated',
  update: vi.fn<SessionContextValue['update']>(),
}
const page = (session: SessionContextValue = guest) => (
  <RouterContext.Provider value={router}>
    <SessionContext.Provider value={session}>
      <SubscriptionContext.Provider value={subscription}>
        <SWRConfig value={{ provider: () => new Map(), revalidateOnMount: false }}>
          <ContactPage />
        </SWRConfig>
      </SubscriptionContext.Provider>
    </SessionContext.Provider>
  </RouterContext.Provider>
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

  it('opens and closes live chat on successive clicks', () => {
    const widget = {
      close: vi.fn<HubSpotConversationsWidget['close']>(),
      load: vi.fn<HubSpotConversationsWidget['load']>(),
      open: vi.fn<HubSpotConversationsWidget['open']>(),
    }
    vi.stubGlobal('HubSpotConversations', { widget })
    render(page())
    const chat = screen.getByRole('button', { name: /Live chat/u })
    fireEvent.click(chat)
    expect(widget.load).toHaveBeenCalledWith({ widgetOpen: true })
    expect(widget.open).toHaveBeenCalledOnce()
    fireEvent.click(chat)
    expect(widget.close).toHaveBeenCalledOnce()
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
