import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { renderDashboard } from '@/__tests__/components/Dashboard/render-dashboard'
import DashboardShell from '@/components/Dashboard/dashboard-shell'
import HomepageShell from '@/components/Homepage/homepage-shell'
import { SitePalette } from '@/components/site-palette'

const pageGray = () => getComputedStyle(document.body).getPropertyValue('--color-gray-900').trim()

describe(SitePalette, () => {
  it('covers the whole page while the public shell is mounted', () => {
    const { unmount } = renderDashboard(
      <HomepageShell seo={{ description: 'Test', title: 'Test' }} />,
    )
    expect(pageGray()).toBe('#141621')

    unmount()
    expect(pageGray()).toBe('')
  })

  it('covers the whole page while the dashboard shell is mounted', () => {
    const { unmount } = renderDashboard(
      <DashboardShell>
        <p>Dashboard content</p>
      </DashboardShell>,
    )
    expect(pageGray()).toBe('#141621')

    unmount()
    expect(pageGray()).toBe('')
  })

  it('is part of the server HTML', () => {
    expect(renderToString(<SitePalette />)).toContain('--color-gray-900: #141621')
  })
})
