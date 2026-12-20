import { render, screen } from '@testing-library/react'
import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime'
import { describe, expect, it } from 'vitest'

import { createMockRouter } from '@/__tests__/utils/mock-factories'
import NewFeaturesCard from '@/components/Dashboard/Features/new-features-card'
import { SubscriptionContext } from '@/hooks/use-subscription'

const router = createMockRouter({ isReady: false })
const subscription = { isLoading: false, isSubscribed: false, subscription: null }

describe(NewFeaturesCard, () => {
  it("renders the master toggle and links to What's New", () => {
    render(
      <RouterContext.Provider value={router}>
        <SubscriptionContext.Provider value={subscription}>
          <NewFeaturesCard />
        </SubscriptionContext.Provider>
      </RouterContext.Provider>,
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
