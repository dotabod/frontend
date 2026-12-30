import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  dashboardEnvironment,
  renderDashboard,
} from '@/__tests__/components/Dashboard/render-dashboard'

const renderBilling = async () => {
  const { default: BillingPage } = await import('@/app/(dashboard)/dashboard/billing/billing-page')
  renderDashboard(<BillingPage />, {
    pathname: '/dashboard/billing',
    status: 'ACTIVE',
  })
}

describe('Dashboard Billing Page', () => {
  beforeEach(dashboardEnvironment)

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('renders the current plan and a single portal button above plan selection', async () => {
    await renderBilling()
    expect(screen.getByRole('heading', { name: 'Billing' })).toBeInTheDocument()
    expect(screen.queryByText(/your current plan, renewal date/iu)).not.toBeInTheDocument()
    const comparison = screen.getByRole('heading', { name: 'Compare plans' })
    const overview = screen.getByRole('heading', { name: 'Your Pro plan is active' })
    expect(overview.compareDocumentPosition(comparison)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(screen.getByRole('button', { name: /open billing portal/iu })).toBeVisible()
    expect(comparison.closest('section')).toHaveTextContent('Free')
  })

  it('opens the checkout chosen before signing in with Twitch', async () => {
    window.history.replaceState(null, '', '/dashboard/billing?plan=PRO&period=annual&paypal=true')
    const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json({}, { status: 503 }))
    vi.stubGlobal('fetch', request)
    const { default: BillingPage } =
      await import('@/app/(dashboard)/dashboard/billing/billing-page')
    renderDashboard(<BillingPage />, {
      pathname: '/dashboard/billing',
      search: 'plan=PRO&period=annual&paypal=true',
    })
    await waitFor(() => {
      expect(request).toHaveBeenCalledWith(
        '/api/paypal/create-checkout',
        expect.objectContaining({ body: JSON.stringify({ period: 'annual' }) }),
      )
    })
    expect(window.location.search).toBe('')
  })

  it('shows inline guidance when no Stripe customer portal can be opened', async () => {
    const guidance = 'No active Stripe billing profile found.'
    const request = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json(
        {
          code: 'NO_STRIPE_CUSTOMER',
          guidance,
        },
        { status: 404 },
      ),
    )
    vi.stubGlobal('fetch', request)
    await renderBilling()
    fireEvent.click(screen.getByRole('button', { name: /open billing portal/iu }))
    // happy-dom keeps antd's enter animation at zero opacity, so check the content only.
    await expect(screen.findByText(guidance)).resolves.toBeInTheDocument()
    expect(request).toHaveBeenCalledWith('/api/stripe/portal', { method: 'POST' })
  })
})
