import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { SubscriptionContext } from '@/hooks/use-subscription'

import { FeatureWrapper } from '../card'

const freeAccount = { isLoading: false, isSubscribed: false, subscription: null }

describe(FeatureWrapper, () => {
  it('keeps the upgrade link focused when the pointer leaves a locked feature', () => {
    render(
      <SubscriptionContext.Provider value={freeAccount}>
        <FeatureWrapper feature='autoOBS' data-testid='feature'>
          OBS setup
        </FeatureWrapper>
      </SubscriptionContext.Provider>,
    )
    const feature = screen.getByTestId('feature')
    expect(feature).toHaveAttribute('tabindex', '0')
    feature.focus()
    const upgrade = screen.getByRole('link', { name: 'Upgrade now' })
    expect(upgrade).toHaveAttribute('href', '/dashboard/billing')
    upgrade.focus()
    fireEvent.mouseEnter(feature)
    fireEvent.mouseLeave(feature)
    expect(upgrade).toHaveFocus()
  })

  it('leaves available features out of the tab order and omits upgrade controls', () => {
    render(
      <SubscriptionContext.Provider value={freeAccount}>
        <FeatureWrapper feature='autoInstaller' data-testid='feature'>
          Install
        </FeatureWrapper>
      </SubscriptionContext.Provider>,
    )
    expect(screen.getByTestId('feature')).not.toHaveAttribute('tabindex')
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})
