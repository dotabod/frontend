import type { Subscription } from '@prisma/client'
import type { Stripe } from 'stripe'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'
import { stripe } from '@/lib/stripe-server'

import { apiRequest } from '../api-fixtures'
import { activeSubscription, sessionCookies, subscriptionLookup } from '../session-fixture'

const route = await import('@/app/api/stripe/portal/route')

describe('/api/stripe/portal', () => {
  const records: { findFirst: () => Promise<Pick<Subscription, 'stripeCustomerId'> | null> } =
    prisma.subscription
  const historicalSubscriptionFindFirstMock = vi.spyOn(records, 'findFirst')
  const getSubscriptionMock = vi.spyOn(subscriptionLookup, 'getSubscription')
  vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_dummy')
  const sessions: {
    create: (
      params: Stripe.BillingPortal.SessionCreateParams,
    ) => Promise<Pick<Stripe.BillingPortal.Session, 'url'>>
  } = stripe.billingPortal.sessions
  const portalCreateMock = vi.spyOn(sessions, 'create')

  beforeEach(() => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_dummy')
    vi.stubEnv('NEXTAUTH_URL', 'https://dotabod.com')
  })

  it('accepts only POST, so Next answers 405 for the rest', () => {
    expect(Object.keys(route)).toStrictEqual(['POST'])
  })

  it('returns 401 when user is not authenticated', async () => {
    const request = apiRequest('/api/stripe/portal', { method: 'POST' })
    const res = await route.POST(request)

    expect(res.status).toBe(401)
    await expect(res.json()).resolves.toStrictEqual({ error: 'Unauthorized' })
  })

  it('creates portal session with active subscription customer ID', async () => {
    getSubscriptionMock.mockResolvedValue({
      ...activeSubscription(),
      stripeCustomerId: 'cus_active_123',
    })
    portalCreateMock.mockResolvedValue({ url: 'https://billing.stripe.com/session/active' })

    const request = apiRequest('/api/stripe/portal', {
      cookies: await sessionCookies('user_123'),
      method: 'POST',
    })
    const res = await route.POST(request)

    expect(historicalSubscriptionFindFirstMock).not.toHaveBeenCalled()
    expect(portalCreateMock).toHaveBeenCalledWith({
      customer: 'cus_active_123',
      return_url: 'https://dotabod.com/dashboard/billing',
    })
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toStrictEqual({
      url: 'https://billing.stripe.com/session/active',
    })
  })

  it('opens the card form directly when asked', async () => {
    getSubscriptionMock.mockResolvedValue({ ...activeSubscription(), stripeCustomerId: 'cus_gift' })
    portalCreateMock.mockResolvedValue({ url: 'https://billing.stripe.com/session/card' })
    const request = apiRequest('/api/stripe/portal', {
      body: { flow: 'payment_method_update' },
      cookies: await sessionCookies('user_123'),
      method: 'POST',
    })
    await route.POST(request)

    expect(portalCreateMock).toHaveBeenCalledWith({
      customer: 'cus_gift',
      flow_data: { type: 'payment_method_update' },
      return_url: 'https://dotabod.com/dashboard/billing',
    })
  })

  it('falls back to historical customer ID when active subscription has none', async () => {
    getSubscriptionMock.mockResolvedValue(null)
    historicalSubscriptionFindFirstMock.mockResolvedValue({ stripeCustomerId: 'cus_hist_123' })
    portalCreateMock.mockResolvedValue({ url: 'https://billing.stripe.com/session/historical' })

    const request = apiRequest('/api/stripe/portal', {
      cookies: await sessionCookies('user_123'),
      method: 'POST',
    })
    const res = await route.POST(request)

    expect(historicalSubscriptionFindFirstMock).toHaveBeenCalledWith({
      orderBy: { updatedAt: 'desc' },
      select: { stripeCustomerId: true },
      where: {
        stripeCustomerId: { not: null },
        userId: 'user_123',
      },
    })
    expect(portalCreateMock).toHaveBeenCalledWith({
      customer: 'cus_hist_123',
      return_url: 'https://dotabod.com/dashboard/billing',
    })
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toStrictEqual({
      url: 'https://billing.stripe.com/session/historical',
    })
  })

  it('returns actionable error when no Stripe customer exists', async () => {
    getSubscriptionMock.mockResolvedValue(null)
    historicalSubscriptionFindFirstMock.mockResolvedValue(null)

    const request = apiRequest('/api/stripe/portal', {
      cookies: await sessionCookies('user_123'),
      method: 'POST',
    })
    const res = await route.POST(request)

    expect(res.status).toBe(400)
    await expect(res.json()).resolves.toStrictEqual({
      code: 'NO_STRIPE_CUSTOMER',
      error: 'No Stripe customer found',
      guidance: 'No active Stripe billing profile found. If you need help, contact support.',
    })
  })
})
