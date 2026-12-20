import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { GiftPreview } from '@/components/Gift/GiftSubscriptionForm/gift-preview'
import { SubscriptionContext } from '@/hooks/use-subscription'

const subscription = { isLoading: false, isSubscribed: false, subscription: null }

describe(GiftPreview, () => {
  it('shows the Twitch chat preview with sender and message', () => {
    render(
      <SubscriptionContext.Provider value={subscription}>
        <GiftPreview senderName='Tester' giftMessage='hello' />
      </SubscriptionContext.Provider>,
    )

    expect(screen.getByText('How it lands in their chat')).toBeInTheDocument()
    expect(screen.getByText('Tester')).toBeInTheDocument()
    expect(screen.getByText('hello')).toBeInTheDocument()
  })

  it('shows an anonymous gift without an empty sender label', () => {
    render(
      <SubscriptionContext.Provider value={subscription}>
        <GiftPreview senderName='Anonymous' giftMessage='Enjoy Pro' />
      </SubscriptionContext.Provider>,
    )
    expect(screen.getByText(/gifted anonymously/iu)).toBeInTheDocument()
    expect(screen.getByText('Enjoy Pro')).toBeInTheDocument()
  })
})
