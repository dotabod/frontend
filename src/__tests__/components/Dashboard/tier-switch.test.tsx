import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { ControlledTierSwitch, TierSwitch } from '@/components/Dashboard/Features/tier-switch'
import { SubscriptionContext } from '@/hooks/use-subscription'

import { renderDashboard } from './render-dashboard'

const freePlan = { isLoading: false, isSubscribed: false, subscription: null }

describe(TierSwitch, () => {
  it('uses its visible string label as the switch accessible name', () => {
    renderDashboard(<TierSwitch settingKey='commandToday' label='Use !today hero stats' />)
    expect(screen.getByRole('switch', { name: 'Use !today hero stats' })).toBeChecked()
  })
})

describe(ControlledTierSwitch, () => {
  it('uses parent state and access checks without subscribing to the settings route', () => {
    const change = vi.fn<(value: boolean) => void>()
    render(
      <SubscriptionContext.Provider value={freePlan}>
        <ControlledTierSwitch settingKey='commandWL' label='Win / loss' checked onChange={change} />
        <ControlledTierSwitch
          settingKey='commandToday'
          label='Today'
          checked={false}
          onChange={change}
        />
      </SubscriptionContext.Provider>,
    )
    const toggle = screen.getByRole('switch', { name: 'Win / loss' })
    expect(toggle).toBeChecked()
    fireEvent.click(toggle)
    expect(change).toHaveBeenCalledExactlyOnceWith(false)
    expect(screen.getByRole('switch', { name: 'Today' })).toBeDisabled()
  })
})
