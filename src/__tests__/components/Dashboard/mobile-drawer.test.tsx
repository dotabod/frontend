import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import DashboardShell from '@/components/Dashboard/dashboard-shell'

import { renderDashboard } from './render-dashboard'

const openDrawer = async () => {
  renderDashboard(
    <DashboardShell>
      <main>Dashboard content</main>
    </DashboardShell>,
    { pathname: '/dashboard/features', status: 'ACTIVE' },
  )
  fireEvent.click(await screen.findByRole('button', { name: 'Open navigation menu' }))
  return within(await screen.findByRole('dialog'))
}

const drawerIsOpen = () => document.querySelector('.ant-drawer-open') !== null

describe('the dashboard menu on a phone', () => {
  beforeEach(() => {
    localStorage.setItem('lastSingleRunAPI', String(Date.now()))
    const matchMedia = window.matchMedia.bind(window)
    // The sidebar asks this to decide it is on a phone.
    vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
      matchMedia(query.startsWith('screen and (max-width: 767') ? '(min-width: 0px)' : query),
    )
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  // The route change closes it, so until then the tapped link can show that the page is loading.
  it('stays open after a tap on another page', async () => {
    const drawer = await openDrawer()

    fireEvent.click(drawer.getByRole('link', { name: 'Chat commands' }))

    expect(drawerIsOpen()).toBeTruthy()
  })

  it('closes after a tap on the current page', async () => {
    const drawer = await openDrawer()

    fireEvent.click(drawer.getByRole('link', { name: 'Overview' }))

    await waitFor(() => {
      expect(drawerIsOpen()).toBeFalsy()
    })
  })
})
