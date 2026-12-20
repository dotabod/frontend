import { fireEvent, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  dashboardEnvironment,
  renderDashboard,
} from '@/__tests__/components/Dashboard/render-dashboard'
import { createMockRouter } from '@/__tests__/utils/mock-factories'
import { SETUP_SIGNAL_KEYS } from '@/lib/setup-signal-keys'

describe('Dashboard Index Page', () => {
  beforeEach(dashboardEnvironment)

  it('renders Twitch setup by default', async () => {
    const { default: SetupPage } = await import('@/pages/dashboard/index')
    renderDashboard(<SetupPage />)
    expect(screen.getByRole('heading', { name: 'Stream setup' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Twitch setup' })).toBeVisible()
  })

  it('keeps verification independent of the selected step', async () => {
    const { default: SetupPage } = await import('@/pages/dashboard/index')
    renderDashboard(<SetupPage />, {
      fallback: { '/api/settings': { settings: [{ key: SETUP_SIGNAL_KEYS.gsi }] } },
      router: createMockRouter({ query: { step: '3' } }),
    })
    expect(screen.getByRole('status')).toHaveTextContent('1 of 4 verified')
    expect(screen.getByRole('button', { name: /Verified Dota 2/u })).not.toHaveAttribute(
      'aria-current',
    )
    expect(screen.getByRole('button', { current: 'step' })).toHaveAccessibleName(/OBS/u)
    expect(screen.getByRole('tab', { name: /Automatic \(OBS\)/u })).toBeInTheDocument()
  })

  it('moves focus to the next step and preserves other query parameters', async () => {
    const { default: SetupPage } = await import('@/pages/dashboard/index')
    const router = createMockRouter({ query: { type: 'manual' } })
    renderDashboard(<SetupPage />, { router })
    fireEvent.click(screen.getByRole('button', { name: 'Next: Dota 2' }))
    expect(screen.getByRole('button', { name: /^Dota 2/u })).toHaveFocus()
    expect(router.replace).toHaveBeenCalledWith(
      { pathname: '/dashboard', query: { step: 2, type: 'manual' } },
      undefined,
      { shallow: true },
    )
  })
})
