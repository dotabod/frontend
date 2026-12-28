import type { Subscription } from '@prisma/client'
import type { Stripe } from 'stripe'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'
import { stripe } from '@/lib/stripe-server'

import { createApiMocks } from '../api-fixtures'
import { activeSubscription, sessionCookies, subscriptionLookup } from '../session-fixture'

const { default: handler } = await import('@/pages/api/stripe/portal')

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

  it('returns 405 for non-POST requests', async () => {
    const { req, res } = createApiMocks({ method: 'GET' })

    await handler(req, res)

    expect(res.statusCode).toBe(405)
    expect(res._getJSONData()).toStrictEqual({ error: 'Method not allowed' })
  })

  it('returns 401 when user is not authenticated', async () => {
    const { req, res } = createApiMocks({ method: 'POST' })
    await handler(req, res)

    expect(res.statusCode).toBe(401)
    expect(res._getJSONData()).toStrictEqual({ error: 'Unauthorized' })
  })

  it('creates portal session with active subscription customer ID', async () => {
    getSubscriptionMock.mockResolvedValue({
      ...activeSubscription(),
      stripeCustomerId: 'cus_active_123',
    })
    portalCreateMock.mockResolvedValue({ url: 'https://billing.stripe.com/session/active' })

    const { req, res } = createApiMocks({
      cookies: await sessionCookies('user_123'),
      method: 'POST',
    })
    await handler(req, res)

    expect(historicalSubscriptionFindFirstMock).not.toHaveBeenCalled()
    expect(portalCreateMock).toHaveBeenCalledWith({
      customer: 'cus_active_123',
      return_url: 'https://dotabod.com/dashboard/billing',
    })
    expect(res.statusCode).toBe(200)
    expect(res._getJSONData()).toStrictEqual({ url: 'https://billing.stripe.com/session/active' })
  })

  it('opens the card form directly when asked', async () => {
    getSubscriptionMock.mockResolvedValue({ ...activeSubscription(), stripeCustomerId: 'cus_gift' })
    portalCreateMock.mockResolvedValue({ url: 'https://billing.stripe.com/session/card' })
    const { req, res } = createApiMocks({
      cookies: await sessionCookies('user_123'),
      method: 'POST',
    })
    req.body = { flow: 'payment_method_update' }
    await handler(req, res)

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

    const { req, res } = createApiMocks({
      cookies: await sessionCookies('user_123'),
      method: 'POST',
    })
    await handler(req, res)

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
    expect(res.statusCode).toBe(200)
    expect(res._getJSONData()).toStrictEqual({
      url: 'https://billing.stripe.com/session/historical',
    })
  })

  it('returns actionable error when no Stripe customer exists', async () => {
    getSubscriptionMock.mockResolvedValue(null)
    historicalSubscriptionFindFirstMock.mockResolvedValue(null)

    const { req, res } = createApiMocks({
      cookies: await sessionCookies('user_123'),
      method: 'POST',
    })
    await handler(req, res)

    expect(res.statusCode).toBe(400)
    expect(res._getJSONData()).toStrictEqual({
      code: 'NO_STRIPE_CUSTOMER',
      error: 'No Stripe customer found',
      guidance: 'No active Stripe billing profile found. If you need help, contact support.',
    })
  })
})
