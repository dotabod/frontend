import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import { createMockRouter } from '@/__tests__/utils/mock-factories'
import DashboardShell from '@/components/Dashboard/dashboard-shell'

import { renderDashboard } from './render-dashboard'

const renderShell = (pastDue = false) => {
  const pathname = '/dashboard/features'
  renderDashboard(
    <DashboardShell>
      <main>Dashboard content</main>
    </DashboardShell>,
    {
      router: createMockRouter({ asPath: pathname, pathname }),
      status: pastDue ? 'PAST_DUE' : 'ACTIVE',
    },
  )
}

describe('DashboardShell responsive navigation', () => {
  beforeEach(() => {
    localStorage.setItem('lastSingleRunAPI', String(Date.now()))
  })

  it('keeps utility navigation visible while the primary links scroll independently', () => {
    renderShell()
    expect(screen.getByTestId('dashboard-viewport')).toHaveClass('h-dvh', 'overflow-hidden')
    expect(screen.getByTestId('dashboard-content-scroll')).toHaveClass('min-h-0', 'overflow-y-auto')
    const navigation = screen.getByRole('navigation', { name: 'Dashboard' })
    expect(navigation).toHaveClass('min-h-0', 'overflow-hidden')
    expect(screen.getByTestId('dashboard-primary-navigation')).toHaveClass(
      'min-h-0',
      'flex-1',
      'overflow-y-auto',
    )
    expect(screen.getByTestId('dashboard-utility-navigation')).toHaveClass('shrink-0')
  })

  it('keeps the team and help links in the utility menu', () => {
    renderShell()
    const menu = within(screen.getByTestId('dashboard-utility-navigation'))
    expect(menu.getByRole('link', { name: 'Team access' })).toBeVisible()
    expect(menu.getByRole('link', { name: 'Help center' })).toBeVisible()
  })

  it('renders the short Diagnostics label with a readable New tag', () => {
    renderShell()
    const diagnosticsLink = screen.getByRole('link', { name: 'Diagnostics New' })
    expect(diagnosticsLink).toHaveClass('min-w-0', 'w-full')
    expect(diagnosticsLink.firstElementChild).toHaveClass('min-w-0', 'truncate')
    expect(within(diagnosticsLink).getByText('New')).toHaveClass('shrink-0')
  })

  it('shows the past-due notice above the page content', () => {
    renderShell(true)
    expect(screen.getByRole('alert')).toHaveTextContent('Your Pro payment failed')
  })
})
