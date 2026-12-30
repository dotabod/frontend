import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App, ConfigProvider } from 'antd'
import { SessionProvider } from 'next-auth/react'
import type { AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime'
import { useSearchParams } from 'next/navigation'
import { StrictMode, useLayoutEffect, useState } from 'react'
import type { ComponentProps } from 'react'
import { SWRConfig } from 'swr'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createMockSession } from '@/__tests__/utils/mock-factories'
import { createMockRouter, Navigation } from '@/__tests__/utils/navigation'
import { BillingPlans } from '@/components/Billing/billing-plans'
import { Pricing } from '@/components/pricing'
import { SubscriptionProvider } from '@/contexts/subscription-context'
import { SubscriptionProviderMain } from '@/hooks/subscription-provider'
import { featureFlags } from '@/lib/feature-flags'
import type { HolidayOffer } from '@/lib/stripe/holiday-offer'
import { getPriceId } from '@/utils/subscription'

interface Options {
  offer?: HolidayOffer | null
  homepage?: boolean
  signedIn?: boolean
  locale?: string
  impersonating?: boolean
  query?: Record<string, string>
  copies?: number
  subscription?: {
    cancelAtPeriodEnd?: boolean
    currentPeriodEnd?: string
    status: string | null
    stripePriceId?: string
    stripeSubscriptionId?: string | null
    transactionType?: string
    tier: string
  }
  credit?: number
}

// The billing page passes its live query in. The homepage is static and doesn't.
const BillingPage = () => <BillingPlans showTitle={false} searchParams={useSearchParams()} />

// Next patches replaceState so that useSearchParams follows it.
const LiveNavigation = ({ children, ...props }: ComponentProps<typeof Navigation>) => {
  const [search, setSearch] = useState(window.location.search)
  useLayoutEffect(() => {
    const followUrl = () => {
      setSearch(window.location.search)
    }
    window.addEventListener('test:replace-state', followUrl)
    return () => {
      window.removeEventListener('test:replace-state', followUrl)
    }
  }, [])
  return (
    <Navigation {...props} search={search}>
      {children}
    </Navigation>
  )
}

const renderPlans = ({
  offer = null,
  homepage = false,
  signedIn = !homepage,
  locale = 'en',
  impersonating = false,
  query,
  copies = 1,
  subscription,
  credit = 0,
}: Options = {}) => {
  const session = createMockSession().data
  session.user.locale = locale
  session.user.isImpersonating = impersonating
  const push = vi.fn<AppRouterInstance['push']>()
  const router = createMockRouter({ push })
  const pathname = homepage ? '/' : '/dashboard/billing'
  const search = new URLSearchParams(query).toString()
  window.history.replaceState(null, '', `${pathname}?${search}`)
  const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json({}, { status: 503 }))
  const fetchPage = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (input === '/api/auth/session') {
      return Response.json(signedIn ? session : {})
    }
    if (input === '/api/settings') {
      return Response.json({ subscription })
    }
    if (input === '/api/stripe/credit-balance') {
      return Response.json({ balance: credit, formatted: `$${(credit / 100).toFixed(2)}` })
    }
    if (input === '/api/stripe/holiday-offer') {
      return Response.json({ offer })
    }
    if (input === '/api/get-total-crypto-interest') {
      return Response.json({ userCount: 8 })
    }
    return await request(input, init)
  }
  vi.stubGlobal('fetch', fetchPage)
  const page = () => (
    <StrictMode>
      <LiveNavigation pathname={pathname} router={router}>
        <SessionProvider session={signedIn ? session : null} refetchOnWindowFocus={false}>
          <SWRConfig value={{ provider: () => new Map() }}>
            <ConfigProvider theme={{ token: { motion: false } }}>
              <App>
                <SubscriptionProviderMain>
                  <SubscriptionProvider>
                    {homepage ? (
                      <Pricing />
                    ) : (
                      Array.from({ length: copies }, (_, copy) => <BillingPage key={copy} />)
                    )}
                  </SubscriptionProvider>
                </SubscriptionProviderMain>
              </App>
            </ConfigProvider>
          </SWRConfig>
        </SessionProvider>
      </LiveNavigation>
    </StrictMode>
  )
  const changeUrl = window.history.replaceState.bind(window.history)
  const replaceState = vi
    .spyOn(window.history, 'replaceState')
    .mockImplementation((data, unused, url) => {
      changeUrl(data, unused, url)
      window.dispatchEvent(new Event('test:replace-state'))
    })
  const view = render(page())
  const rerender = () => {
    view.rerender(page())
  }
  return { push, replaceState, request, rerender }
}

const select = (name: RegExp) => {
  fireEvent.click(screen.getByRole('radio', { name }))
}

const winter: HolidayOffer = {
  code: 'WINTER',
  eligiblePeriods: ['annual'],
  endsAt: '2099-01-01T00:00:00Z',
  label: 'Winter welcome',
  provider: 'stripe',
  startsAt: '2020-12-01T00:00:00Z',
}

const defaults = { ...featureFlags }

describe(BillingPlans, () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    Object.assign(featureFlags, defaults)
  })

  it('presents both homepage plans and displays conditional trial terms before Twitch sign-in', () => {
    renderPlans({ homepage: true })
    expect(screen.getByRole('heading', { name: 'Choose your Dotabod plan' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Get started for free' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Sign in with Twitch' })).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent('14-day free trial')
    expect(screen.getByRole('status')).toHaveTextContent('Otherwise, $6 is due today')
  })

  // This is what /api/settings returns for a member without a plan.
  const freePlan = { status: null, stripePriceId: '', tier: 'FREE' }

  it('shows the trial to signed-in members without a plan', async () => {
    renderPlans({ subscription: freePlan })
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Continue to Stripe' })).toBeEnabled()
    })
    expect(screen.getByRole('status')).toHaveTextContent('14-day free trial')
  })

  it('shows a holiday offer to signed-in members without a plan', async () => {
    renderPlans({ offer: winter, subscription: freePlan })
    select(/annual/iu)
    await expect(screen.findByText('Winter welcome')).resolves.toBeVisible()
  })

  it('passes the signed-in homepage choice through billing before opening a new checkout', () => {
    const { push, request } = renderPlans({ homepage: true, signedIn: true })
    select(/lifetime/iu)
    select(/crypto/iu)
    fireEvent.click(screen.getByRole('button', { name: 'Continue to NOWPayments' }))
    expect(push).toHaveBeenCalledExactlyOnceWith(
      '/dashboard/billing?plan=PRO&period=lifetime&crypto=true',
    )
    expect(request).not.toHaveBeenCalled()
  })

  it('updates the due amount, provider and renewal terms together', () => {
    renderPlans({ homepage: true })
    select(/annual/iu)
    select(/paypal/iu)
    const summary = screen.getByRole('status')
    expect(summary).toHaveTextContent('$57 USD')
    expect(summary).toHaveTextContent('Renews automatically every year')
    select(/crypto/iu)
    expect(summary).toHaveTextContent('new invoice each year')
    select(/lifetime/iu)
    expect(summary).toHaveTextContent('$99 USD')
    expect(summary).toHaveTextContent('No renewal.')
  })

  it('offers Russian help without changing the card default or guaranteeing alternatives', async () => {
    renderPlans({ locale: 'ru-RU' })
    const help = await screen.findByText(/Stripe может отклонить карту/u)
    expect(help.closest('details')).toHaveAttribute('lang', 'ru')
    expect(help.closest('details')).toHaveAttribute('open')
    expect(screen.getByRole('radio', { name: 'Card' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'PayPal' })).toBeVisible()
    expect(screen.getByRole('radio', { name: 'Crypto' })).toBeVisible()
  })

  it('names only enabled alternatives and explains their terms in Russian', async () => {
    featureFlags.enablePaypalPayments = false
    renderPlans({ locale: 'ru' })
    const guidance = await screen.findByText(/Выберите Crypto/u)
    expect(guidance).not.toHaveTextContent('PayPal')
    expect(screen.queryByRole('radio', { name: 'PayPal' })).toBeNull()
    select(/crypto/iu)
    expect(screen.getByText(/Автоматических списаний нет/u)).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent('No automatic charges')
  })

  it('keeps the credit warning visible for PayPal, including lifetime access', async () => {
    renderPlans({ credit: 450 })
    await screen.findByText(/\$4.50 in account credit/u)
    select(/paypal/iu)
    select(/lifetime/iu)
    expect(screen.getByRole('status')).toHaveTextContent(
      '$4.50 account credit doesn’t apply to PayPal',
    )
    expect(screen.getByRole('status')).not.toHaveTextContent('14-day')
  })

  it('consumes a restored annual PayPal choice once, preserving it on checkout failure', async () => {
    const { replaceState, request, rerender } = renderPlans({
      query: { from: 'pricing', paypal: 'true', period: 'annual', plan: 'PRO' },
    })
    const warning = await screen.findByRole('alert')
    expect(warning).toHaveTextContent('couldn’t open checkout')
    rerender()
    expect(replaceState.mock.calls.map((call) => String(call[2]))).toStrictEqual([
      `${window.location.origin}/dashboard/billing?from=pricing`,
    ])
    expect(request).toHaveBeenCalledExactlyOnceWith(
      '/api/paypal/create-checkout',
      expect.objectContaining({ body: JSON.stringify({ period: 'annual' }) }),
    )
    expect(screen.getByRole('radio', { name: /annual/iu })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'PayPal' })).toBeChecked()
  })

  it('opens one checkout when two copies of the plans read the same callback', async () => {
    const { replaceState, request } = renderPlans({
      copies: 2,
      query: { paypal: 'true', period: 'annual', plan: 'PRO' },
    })
    await screen.findByRole('alert')
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'Continue to PayPal' })).toHaveLength(2)
    })
    expect(replaceState).toHaveBeenCalledOnce()
    expect(request).toHaveBeenCalledOnce()
  })

  it('does not open a checkout while the callback is still in the address bar', async () => {
    const { replaceState, request } = renderPlans({
      query: { paypal: 'true', period: 'annual', plan: 'PRO' },
    })
    replaceState.mockImplementation(() => {
      throw new Error('Too many calls to the history API')
    })
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Continue to PayPal' })).toBeEnabled()
    })
    expect(replaceState).toHaveBeenCalledOnce()
    expect(request).not.toHaveBeenCalled()
  })

  it('preserves an explicit lifetime crypto callback for a new account', async () => {
    const { request } = renderPlans({
      query: { crypto: 'true', period: 'lifetime', plan: 'PRO' },
    })
    const warning = await screen.findByRole('alert')
    expect(warning).toHaveFocus()
    expect(request).toHaveBeenCalledExactlyOnceWith(
      '/api/stripe/create-checkout',
      expect.objectContaining({
        body: JSON.stringify({
          paymentMethod: 'crypto',
          priceId: getPriceId('PRO', 'lifetime', true),
          userId: 'user-123',
        }),
      }),
    )
    expect(screen.getByRole('radio', { name: /lifetime/iu })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Crypto' })).toBeChecked()
    expect(screen.getByRole('status')).toHaveTextContent('No renewal.')
  })

  it('stops a disabled callback without starting card checkout and keeps support available', async () => {
    featureFlags.enableCryptoPayments = false
    featureFlags.enablePaypalPayments = false
    const { request } = renderPlans({
      query: { crypto: 'true', period: 'lifetime', plan: 'PRO' },
    })
    const warning = await screen.findByRole('alert')
    expect(warning).toHaveTextContent('unavailable')
    expect(request).not.toHaveBeenCalled()
    expect(screen.queryByRole('group', { name: 'Payment method' })).toBeNull()
    expect(screen.getByText('Card via Stripe')).toBeVisible()
    expect(screen.getByRole('radio', { name: /lifetime/iu })).toBeChecked()
  })

  it('prevents an old callback from opening a new checkout for a lifetime member', async () => {
    const { request } = renderPlans({
      query: { period: 'monthly', plan: 'PRO' },
      subscription: {
        status: 'ACTIVE',
        stripeSubscriptionId: null,
        tier: 'PRO',
        transactionType: 'LIFETIME',
      },
    })
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'You have lifetime access' })).toBeDisabled()
    })
    expect(request).not.toHaveBeenCalled()
    expect(screen.queryByRole('group', { name: 'Billing period' })).toBeNull()
    expect(screen.getByText('one-time')).toBeVisible()
  })

  it('limits public previews to eligible card periods and explains the sign-in check', async () => {
    renderPlans({ homepage: true, offer: winter })
    expect(screen.queryByText(winter.label)).toBeNull()
    select(/annual/iu)
    await screen.findByText(winter.label)
    const summary = screen.getByRole('status')
    expect(summary).toHaveTextContent('Sign in to check eligibility')
    expect(summary).toHaveTextContent('Regular price')
  })

  it('hides the discount for other payment methods and lifetime purchases', async () => {
    renderPlans({ homepage: true, offer: winter })
    select(/annual/iu)
    await screen.findByText(winter.label)
    const summary = screen.getByRole('status')
    select(/paypal/iu)
    expect(summary).not.toHaveTextContent(winter.label)
    select(/crypto/iu)
    expect(summary).not.toHaveTextContent(winter.label)
    select(/card/iu)
    await screen.findByText(winter.label)
    select(/lifetime/iu)
    expect(summary).not.toHaveTextContent(winter.label)
  })

  it('carries the displayed discount through billing without sending a client-selected code', async () => {
    const { push } = renderPlans({ homepage: true, offer: winter, signedIn: true })
    select(/annual/iu)
    await screen.findByText(winter.label)
    fireEvent.click(screen.getByRole('button', { name: 'Continue to Stripe' }))
    expect(push).toHaveBeenCalledExactlyOnceWith(
      '/dashboard/billing?plan=PRO&period=annual&holiday=true',
    )
  })

  it('protects a preview through the callback even when no offer is available after sign-in', async () => {
    const { replaceState, request } = renderPlans({
      query: { holiday: 'true', period: 'annual', plan: 'PRO' },
    })
    await screen.findByRole('alert')
    expect(replaceState).toHaveBeenCalledOnce()
    expect(window.location.href).toMatch(/\/dashboard\/billing$/u)
    expect(request).toHaveBeenCalledExactlyOnceWith(
      '/api/stripe/create-checkout',
      expect.objectContaining({
        body: JSON.stringify({
          expectHolidayOffer: true,
          priceId: getPriceId('PRO', 'annual', false),
          userId: 'user-123',
        }),
      }),
    )
  })

  it('removes a rejected promotion without retrying at full price', async () => {
    const { request } = renderPlans({ offer: winter })
    select(/annual/iu)
    await screen.findByText(winter.label)
    request.mockResolvedValueOnce(
      Response.json({ code: 'HOLIDAY_OFFER_UNAVAILABLE' }, { status: 409 }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Continue to Stripe' }))
    await screen.findByRole('alert')
    expect(screen.queryByText(winter.label)).toBeNull()
    expect(request).toHaveBeenCalledOnce()
    expect(request.mock.calls[0]?.[1]?.body).toContain('"expectHolidayOffer":true')
  })

  it('clears a failed card attempt when the player chooses an alternative', async () => {
    const { request } = renderPlans()
    const button = screen.getByRole('button', { name: 'Continue to Stripe' })
    await waitFor(() => {
      expect(button).toBeEnabled()
    })
    request.mockResolvedValueOnce(
      Response.json({ code: 'HOLIDAY_OFFER_UNAVAILABLE' }, { status: 409 }),
    )
    fireEvent.click(button)
    const warning = await screen.findByRole('alert')
    expect(warning).toHaveTextContent(
      'This holiday offer is no longer available. Review the price before trying again.',
    )
    select(/paypal/iu)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('button', { name: 'Continue to PayPal' })).toBeEnabled()
  })

  it('lets an existing crypto member cancel a switch without opening another checkout', async () => {
    const { request } = renderPlans({
      subscription: {
        status: 'ACTIVE',
        stripeSubscriptionId: 'crypto_test',
        tier: 'PRO',
        transactionType: 'RECURRING',
      },
    })
    await screen.findByRole('button', { name: 'Pay next invoice early' })
    expect(screen.getByRole('radio', { name: 'Crypto' })).toBeChecked()
    select(/card/iu)
    const change = screen.getByRole('button', { name: 'Review plan change' })
    fireEvent.click(change)
    const cancel = await screen.findByRole('button', { name: 'Keep current plan' })
    expect(change).toBeDisabled()
    fireEvent.click(cancel)
    await screen.findByRole('button', { name: 'Review plan change' })
    expect(change).toBeEnabled()
    expect(request).not.toHaveBeenCalled()
  })

  it('hides all purchase controls for impersonated sessions', () => {
    renderPlans({ impersonating: true })
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByRole('radio')).toBeNull()
  })

  it('shows the end date instead of a checkout for a canceled PayPal plan', async () => {
    const { request } = renderPlans({
      subscription: {
        cancelAtPeriodEnd: true,
        currentPeriodEnd: '2099-01-15T12:00:00.000Z',
        status: 'ACTIVE',
        stripeSubscriptionId: 'paypal_I-1',
        tier: 'PRO',
        transactionType: 'RECURRING',
      },
    })

    await expect(
      screen.findByRole('button', { name: /You have Pro until .*2099/u }),
    ).resolves.toBeDisabled()
    select(/lifetime/iu)
    expect(screen.getByRole('button', { name: 'Upgrade to lifetime' })).toBeEnabled()
    expect(request).not.toHaveBeenCalled()
  })
})
