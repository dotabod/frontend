import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { App, ConfigProvider } from 'antd'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { GiftSubscriptionForm } from '@/components/Gift/GiftSubscriptionForm/gift-subscription-form'
import { SubscriptionContext } from '@/hooks/use-subscription'
import { createGiftCheckoutSession } from '@/lib/gift-subscription'
import { getServerSideProps } from '@/pages/gift'

const subscription = { isLoading: false, isSubscribed: false, subscription: null }

const order = (recipientUsername?: string) => (
  <SubscriptionContext.Provider value={subscription}>
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App>
        <GiftSubscriptionForm recipientUsername={recipientUsername} />
      </App>
    </ConfigProvider>
  </SubscriptionContext.Provider>
)

const submit = () => {
  fireEvent.submit(screen.getByRole('form', { name: 'Gift subscription' }))
}

describe(GiftSubscriptionForm, () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_STRIPE_CREDIT_PRICE_ID', 'price_gift')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('updates the chat preview and total without sending a request', async () => {
    const request = vi.fn<typeof fetch>()
    vi.stubGlobal('fetch', request)
    render(order())
    fireEvent.change(screen.getByLabelText(/your name/iu), { target: { value: 'Tester' } })
    fireEvent.change(screen.getByPlaceholderText('Add a personal message'), {
      target: { value: 'Enjoy Pro' },
    })
    fireEvent.click(screen.getByRole('button', { name: '3 months' }))
    const sender = await screen.findByText('Tester')
    expect(sender).toBeInTheDocument()
    expect(screen.getByText('Enjoy Pro', { selector: 'span' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /continue to payment · \$18/iu })).toBeEnabled()
    expect(request).not.toHaveBeenCalled()
  })

  it('sends the chosen months once and lets the buyer correct a missing recipient', async () => {
    const pending = Promise.withResolvers<Response>()
    const request = vi.fn<typeof fetch>().mockReturnValueOnce(pending.promise)
    vi.stubGlobal('fetch', request)
    render(order())
    const recipient = screen.getByLabelText(/recipient.s twitch username/iu)
    fireEvent.change(recipient, { target: { value: 'missing' } })
    fireEvent.click(screen.getByRole('button', { name: '6 months' }))
    submit()
    await waitFor(() => {
      expect(request).toHaveBeenCalledOnce()
    })
    submit()
    const pay = screen.getByRole('button', { name: /continue to payment/iu })
    expect(pay).toBeDisabled()
    pending.resolve(Response.json({ error: 'Recipient not found' }, { status: 404 }))
    const form = screen.getByRole('form', { name: 'Gift subscription' })
    const error = await within(form).findByText('Recipient not found')
    expect(error).toBeInTheDocument()
    const recipientValues = { recipientUsername: 'missing' }
    expect(request).toHaveBeenCalledExactlyOnceWith(
      '/api/stripe/create-gift-checkout',
      expect.objectContaining({
        body: JSON.stringify({ ...recipientValues, priceId: 'price_gift', quantity: 6 }),
        method: 'POST',
      }),
    )
    await act(async () => {
      fireEvent.change(recipient, { target: { value: 'another' } })
      await Promise.resolve()
    })
    expect(pay).toBeEnabled()
  })

  it('discards an outstanding checkout when switching recipients', async () => {
    const pending = Promise.withResolvers<Response>()
    const request = vi.fn<typeof fetch>().mockReturnValueOnce(pending.promise)
    vi.stubGlobal('fetch', request)
    const { rerender } = render(order('first'))
    submit()
    await waitFor(() => {
      expect(request).toHaveBeenCalledOnce()
    })
    rerender(order('second'))
    expect(request.mock.calls[0]?.[1]?.signal?.aborted).toBeTruthy()
    pending.resolve(Response.json({ error: 'Recipient not found' }, { status: 404 }))
    const recipient = await screen.findByDisplayValue('second')
    expect(recipient).toBeDisabled()
    expect(screen.queryByText('Recipient not found')).not.toBeInTheDocument()
  })

  it('accepts a Stripe checkout link only on a successful response', async () => {
    const url = 'https://checkout.stripe.com/c/pay/test'
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ url }))
      .mockResolvedValueOnce(Response.json({ url }, { status: 500 }))
      .mockResolvedValueOnce(Response.json({ url: 'https://example.com/invalid' }))
    vi.stubGlobal('fetch', request)
    const params = { priceId: 'price_gift', quantity: 1, recipientUsername: 'recipient' }
    await expect(createGiftCheckoutSession(params)).resolves.toStrictEqual({ url })
    await expect(createGiftCheckoutSession(params)).resolves.toHaveProperty('error')
    await expect(createGiftCheckoutSession(params)).resolves.toHaveProperty('error')
  })
})

describe('Legacy gift links', () => {
  it('redirects to the recipient before rendering and preserves cancellation feedback', async () => {
    await expect(
      getServerSideProps({ query: { canceled: 'true', username: 'Streamer' } }),
    ).resolves.toStrictEqual({
      redirect: { destination: '/streamer/gift?canceled=true', permanent: false },
    })
  })

  it.each([{ username: 'invalid/name' }, { username: ['a', 'b'] }])(
    'keeps an invalid or repeated username $username on the generic gift page',
    async ({ username }) => {
      await expect(getServerSideProps({ query: { username } })).resolves.toStrictEqual({
        props: { canceled: false },
      })
    },
  )
})
