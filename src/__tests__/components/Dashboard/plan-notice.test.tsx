import { setTimeout } from 'node:timers/promises'

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App } from 'antd'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { GiftEndingNotice } from '@/components/Dashboard/gift-ending-notice'
import { PlanNotice } from '@/components/Dashboard/plan-notice'
import { useSubscription } from '@/hooks/use-subscription'
import type { SubscriptionRow } from '@/utils/subscription'

import { renderDashboard } from './render-dashboard'

const Notice = ({ pathname }: { pathname: string }) => (
  <PlanNotice pathname={pathname} subscription={useSubscription().subscription} />
)

const card = {
  cancelAtPeriodEnd: false,
  metadata: {},
  status: 'ACTIVE',
  stripePriceId: 'price_monthly',
  stripeSubscriptionId: 'sub_test',
  tier: 'PRO',
  transactionType: 'RECURRING',
} satisfies Partial<SubscriptionRow>
const gift = { ...card, metadata: { isAutoApplied: 'true' } }
const free = { status: null, stripePriceId: '', tier: 'FREE' } satisfies Partial<SubscriptionRow>

const show = (
  subscription: Partial<SubscriptionRow>,
  { pathname = '/dashboard/features', settings = [{ key: 'gsi_first_seen_at' }] } = {},
) =>
  renderDashboard(<Notice pathname={pathname} />, {
    fallback: {
      '/api/settings': { settings, subscription },
      '/api/stripe/gift-renewal': new Date('2027-01-15T00:00:00Z'),
    },
  })

describe(PlanNotice, () => {
  beforeEach(() => {
    localStorage.clear()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('opens the card form for a gift that is about to end', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ guidance: 'Try later' }, { status: 500 }))
    vi.stubGlobal('fetch', request)
    show(gift)
    expect(screen.getByRole('alert')).toHaveTextContent('Your gifted Pro ends on')
    fireEvent.click(screen.getByRole('button', { name: 'Add a card' }))
    await expect(screen.findByText('Try later')).resolves.toBeInTheDocument()
    expect(request).toHaveBeenCalledWith(
      '/api/stripe/portal',
      expect.objectContaining({ body: '{"flow":"payment_method_update"}' }),
    )
  })

  it.each([
    { days: 3, notices: 1 },
    { days: 40, notices: 0 },
  ])('shows $notices notices when a gift has $days days left', async ({ days, notices }) => {
    const endsAt = new Date(Date.now() + days * 86_400_000).toISOString()
    const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ endsAt }))
    vi.stubGlobal('fetch', request)
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <App>
          <GiftEndingNotice />
        </App>
      </SWRConfig>,
    )
    await waitFor(() => {
      expect(request).toHaveBeenCalledWith('/api/stripe/gift-renewal')
    })
    // Let the response reach the component before checking that nothing appeared.
    await act(async () => {
      await setTimeout(20)
    })
    expect(screen.queryAllByRole('alert')).toHaveLength(notices)
  })

  it('explains an ended gift instead of a failed payment', () => {
    show({ ...gift, status: 'PAST_DUE', tier: 'FREE' })
    expect(screen.getByRole('alert')).toHaveTextContent('Your gifted Pro has ended')
  })

  it('offers cheaper plans to monthly members until they dismiss it', () => {
    const { unmount } = show(card)
    expect(screen.getByRole('status')).toHaveTextContent('$57 a year')
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('status')).toBeNull()
    unmount()
    show(card)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('offers Pro to free members once Dotabod receives their games', () => {
    show(free)
    expect(screen.getByRole('status')).toHaveTextContent('14 days free')
  })

  it.each<{
    name: string
    options: Parameters<typeof show>[1]
    plan: Partial<SubscriptionRow>
  }>([
    { name: 'a free member still setting up', options: { settings: [] }, plan: free },
    { name: 'the billing page', options: { pathname: '/dashboard/billing' }, plan: free },
    { name: 'a plan that is ending', options: {}, plan: { ...card, cancelAtPeriodEnd: true } },
    { name: 'a PayPal plan', options: {}, plan: { ...card, stripeSubscriptionId: 'paypal_x' } },
    { name: 'a lifetime plan', options: {}, plan: { ...card, transactionType: 'LIFETIME' } },
  ])('shows no upgrade for $name', ({ options, plan }) => {
    show(plan, options)
    expect(screen.queryByRole('status')).toBeNull()
  })
})
