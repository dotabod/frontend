import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderDashboard } from '@/__tests__/components/Dashboard/render-dashboard'
import { createMockRouter } from '@/__tests__/utils/mock-factories'
import { BillingOverview } from '@/components/Billing/billing-overview'
import { SubscriptionAlerts } from '@/components/Subscription/subscription-alerts'
import { SubscriptionStatus } from '@/components/Subscription/subscription-status'
import type { StatusInfo } from '@/components/Subscription/types'
import type { SubscriptionRow } from '@/utils/subscription'

const giftInfo = { giftCount: 0, giftMessage: '', hasGifts: false, hasLifetime: false }

interface AlertOptions {
  subscription: Partial<SubscriptionRow>
  balance?: number
  statusInfo?: StatusInfo
  hideManageButton?: boolean
  overview?: boolean
}

const renderAlerts = ({
  subscription,
  balance = 0,
  statusInfo,
  hideManageButton,
  overview = false,
}: AlertOptions) => {
  const router = createMockRouter({ pathname: '/dashboard/billing' })
  const handlePortalAccess = vi.fn<() => Promise<void>>().mockResolvedValue()
  const request = vi.fn<typeof fetch>()
  vi.stubGlobal('fetch', request)
  const fallback = {
    '/api/settings': { subscription },
    '/api/stripe/credit-balance': { balance, formatted: `$${(balance / 100).toFixed(2)}` },
  }

  renderDashboard(
    <>
      {overview ? (
        <BillingOverview isLoading={false} onOpenPortal={handlePortalAccess} />
      ) : (
        <SubscriptionStatus />
      )}
      <SubscriptionAlerts
        giftInfo={giftInfo}
        statusInfo={statusInfo ?? null}
        handlePortalAccess={handlePortalAccess}
        isLoading={false}
        hideManageButton={hideManageButton}
      />
    </>,
    { fallback, router },
  )
  return { handlePortalAccess, request }
}

describe(SubscriptionAlerts, () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows credit guidance when a member has credit and no active plan', () => {
    const { request } = renderAlerts({
      balance: 5000,
      subscription: {
        cancelAtPeriodEnd: false,
        currentPeriodEnd: new Date('2026-04-01T00:00:00.000Z'),
        status: 'CANCELED',
        stripeCustomerId: null,
        stripeSubscriptionId: null,
      },
    })

    expect(screen.getByText(/credit balance available/iu)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /apply credits now/iu })).toBeInTheDocument()
    expect(screen.getByText(/\$50.00 credit will be applied/iu)).toBeInTheDocument()
    expect(request).not.toHaveBeenCalled()
  })

  it('offers to apply credit only once when the only subscription is past due', () => {
    renderAlerts({
      balance: 600,
      overview: true,
      subscription: {
        cancelAtPeriodEnd: false,
        currentPeriodEnd: new Date('2026-11-01T00:00:00.000Z'),
        status: 'PAST_DUE',
        stripeCustomerId: 'cus_123',
        stripeSubscriptionId: 'sub_past_due',
      },
    })

    expect(screen.getByRole('button', { name: /apply credits now/iu })).toBeInTheDocument()
    expect(screen.queryByText('Account credit')).not.toBeInTheDocument()
  })

  it('uses PayPal guidance throughout the billing overview for a PayPal plan', () => {
    renderAlerts({
      overview: true,
      subscription: {
        status: 'ACTIVE',
        stripeCustomerId: 'cus_test',
        stripeSubscriptionId: 'paypal_test',
        tier: 'PRO',
      },
    })
    expect(screen.getByRole('link', { name: /manage paypal subscription/iu })).toHaveAttribute(
      'href',
      'https://www.paypal.com/myaccount/autopay/',
    )
    expect(screen.queryByText(/stripe/iu)).not.toBeInTheDocument()
  })

  it('distinguishes manual crypto renewal from billing history', () => {
    const { handlePortalAccess } = renderAlerts({
      overview: true,
      subscription: {
        currentPeriodEnd: new Date('2027-02-19T00:00:00Z'),
        status: 'ACTIVE',
        stripeCustomerId: 'cus_test',
        stripeSubscriptionId: 'crypto_test',
        tier: 'PRO',
      },
    })
    expect(screen.getByText(/crypto payments are manual/iu)).toBeVisible()
    expect(screen.queryByText('Renews')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'View billing history' }))
    expect(handlePortalAccess).toHaveBeenCalledOnce()
  })

  it('opens the portal for PAST_DUE with a Stripe customer and no stripeSubscriptionId', () => {
    const { handlePortalAccess } = renderAlerts({
      statusInfo: { badge: 'red', type: 'error' },
      subscription: {
        cancelAtPeriodEnd: false,
        currentPeriodEnd: new Date('2026-04-01T00:00:00.000Z'),
        status: 'PAST_DUE',
        stripeCustomerId: 'cus_123',
        stripeSubscriptionId: null,
      },
    })

    fireEvent.click(screen.getByRole('button', { name: /update payment/iu }))
    expect(handlePortalAccess).toHaveBeenCalledOnce()
  })

  it('shows Renew Now when a subscription is ending soon and actions are enabled', () => {
    const { handlePortalAccess } = renderAlerts({
      statusInfo: { badge: 'red', message: 'Ending in 4 days', type: 'warning' },
      subscription: {
        cancelAtPeriodEnd: true,
        currentPeriodEnd: new Date('2026-04-01T00:00:00.000Z'),
        isGift: false,
        status: 'ACTIVE',
        stripeCustomerId: 'cus_123',
        stripeSubscriptionId: 'sub_123',
      },
    })

    fireEvent.click(screen.getByRole('button', { name: /renew now/iu }))
    expect(handlePortalAccess).toHaveBeenCalledOnce()
  })

  it('uses the context balance for live plans and omits duplicate management actions', () => {
    renderAlerts({
      balance: 600,
      hideManageButton: true,
      statusInfo: { badge: 'red', type: 'warning' },
      subscription: { metadata: { creditBalance: 5000 }, status: 'ACTIVE' },
    })
    expect(screen.getByText(/\$6.00 credit will be applied/iu)).toBeVisible()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('refreshes the plan and balance after one credit application', async () => {
    const { request } = renderAlerts({ balance: 600, subscription: { status: 'CANCELED' } })
    const pending = Promise.withResolvers<Response>()
    request
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce(Response.json({ subscription: { status: 'ACTIVE' } }))
      .mockResolvedValueOnce(Response.json({ balance: 0, formatted: '$0.00' }))
    const apply = screen.getByRole('button', { name: /apply credits now/iu })
    fireEvent.click(apply)
    expect(apply).toBeDisabled()
    fireEvent.click(apply)
    expect(request).toHaveBeenCalledOnce()
    pending.resolve(Response.json({ success: true }))
    await waitFor(() => {
      expect(screen.queryByText('Credit balance available')).not.toBeInTheDocument()
    })
    expect(request.mock.calls.map(([url]) => url)).toStrictEqual([
      '/api/stripe/apply-gift-credit',
      '/api/settings',
      '/api/stripe/credit-balance',
    ])
  })
})
