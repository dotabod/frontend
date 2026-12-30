import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  dashboardEnvironment,
  renderDashboard,
} from '@/__tests__/components/Dashboard/render-dashboard'

describe('Dashboard Managers Page', () => {
  beforeEach(dashboardEnvironment)

  it('shows approved moderators as selected in the real managers form', async () => {
    const { default: ManagersPage } =
      await import('@/app/(dashboard)/dashboard/managers/managers-page')
    renderDashboard(<ManagersPage />, {
      fallback: {
        '/api/get-approved-moderators': [{ moderatorChannelId: 123 }],
        '/api/get-moderated-channels': [],
        '/api/get-moderators': [{ user_id: '123', user_login: 'example', user_name: 'Example' }],
      },
      status: 'ACTIVE',
    })
    expect(screen.getByRole('heading', { name: 'Team access' })).toBeVisible()
    expect(screen.getByText('Example')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Save managers' })).toBeEnabled()
  })

  it('hides manager controls while impersonating a channel', async () => {
    const { default: ManagersPage } =
      await import('@/app/(dashboard)/dashboard/managers/managers-page')
    renderDashboard(<ManagersPage />, { isImpersonating: true, status: 'ACTIVE' })
    expect(screen.queryByRole('button', { name: 'Save managers' })).not.toBeInTheDocument()
  })
})
