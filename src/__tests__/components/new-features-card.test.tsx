import { render, screen } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { describe, expect, it } from 'vitest'

import { Navigation } from '@/__tests__/utils/navigation'
import NewFeaturesCard from '@/components/Dashboard/Features/new-features-card'
import { SubscriptionContext } from '@/hooks/use-subscription'

const subscription = { isLoading: false, isSubscribed: false, subscription: null }

describe(NewFeaturesCard, () => {
  it("renders the master toggle and links to What's New", () => {
    render(
      <Navigation>
        <SWRConfig value={{ isPaused: () => true }}>
          <SubscriptionContext.Provider value={subscription}>
            <NewFeaturesCard />
          </SubscriptionContext.Provider>
        </SWRConfig>
      </Navigation>,
    )

    expect(screen.getByText('New features')).toBeInTheDocument()
    expect(
      screen.getByRole('switch', { name: /Automatically enable new features/u }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /See what's new/u })).toHaveAttribute(
      'href',
      '/dashboard/whats-new',
    )
  })
})
