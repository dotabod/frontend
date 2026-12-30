import { fireEvent, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  dashboardEnvironment,
  renderDashboard,
} from '@/__tests__/components/Dashboard/render-dashboard'
import { SETUP_SIGNAL_KEYS } from '@/lib/setup-signal-keys'

describe('Dashboard Index Page', () => {
  beforeEach(dashboardEnvironment)

  it('renders Twitch setup by default', async () => {
    const { default: SetupPage } = await import('@/app/(dashboard)/dashboard/setup-page')
    renderDashboard(<SetupPage />)
    expect(screen.getByRole('heading', { name: 'Stream setup' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Twitch setup' })).toBeVisible()
  })

  it('keeps verification independent of the selected step', async () => {
    const { default: SetupPage } = await import('@/app/(dashboard)/dashboard/setup-page')
    renderDashboard(<SetupPage />, {
      fallback: { '/api/settings': { settings: [{ key: SETUP_SIGNAL_KEYS.gsi }] } },
      search: 'step=3',
    })
    expect(screen.getByRole('status')).toHaveTextContent('1 of 4 verified')
    expect(screen.getByRole('button', { name: /Verified Dota 2/u })).not.toHaveAttribute(
      'aria-current',
    )
    expect(screen.getByRole('button', { current: 'step' })).toHaveAccessibleName(/OBS/u)
    expect(screen.getByRole('tab', { name: /Automatic \(OBS\)/u })).toBeInTheDocument()
  })

  it('moves focus to the next step and preserves other query parameters', async () => {
    const { default: SetupPage } = await import('@/app/(dashboard)/dashboard/setup-page')
    window.history.replaceState(null, '', '/dashboard?type=manual')
    renderDashboard(<SetupPage />, { search: 'type=manual' })
    fireEvent.click(screen.getByRole('button', { name: 'Next: Dota 2' }))
    expect(screen.getByRole('button', { name: /^Dota 2/u })).toHaveFocus()
    expect(window.location.pathname).toBe('/dashboard')
    expect(Object.fromEntries(new URLSearchParams(window.location.search))).toStrictEqual({
      step: '2',
      type: 'manual',
    })
  })

  it('celebrates a payment once and keeps only the step in the URL', async () => {
    const { default: SetupPage } = await import('@/app/(dashboard)/dashboard/setup-page')
    const search = 'paid=true&trial=true&trialDays=7&step=1'
    window.history.replaceState(null, '', `/dashboard?${search}`)
    renderDashboard(<SetupPage />, { search })
    await expect(screen.findByText(/Your 7-day trial/u)).resolves.toBeInTheDocument()
    expect(window.location.search).toBe('?step=1')
  })
})
