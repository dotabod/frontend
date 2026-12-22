import { SubscriptionStatus, SubscriptionTier, TransactionType } from '@prisma/client'
import type { Subscription } from '@prisma/client'
import { describe, expect, it, vi } from 'vitest'

import { createNodePrismaClient } from '@/lib/db'
import { getSubscription } from '@/lib/server/get-subscription'
import { getBillingSummaryInfo, getSubscriptionTier } from '@/utils/subscription'

describe('Subscription priority logic', () => {
  it('should prioritize non-gift active subscription over gift subscription', async () => {
    // Setup test data
    const giftSubscription: Subscription = {
      cancelAtPeriodEnd: false,
      createdAt: new Date(),
      currentPeriodEnd: null,
      id: '3c8bc61e-5cc6-42a1-b380-1f4f9037e2be',
      isGift: true,
      metadata: null,
      status: SubscriptionStatus.ACTIVE,
      stripeCustomerId: '',
      stripePriceId: '',
      stripeSubscriptionId: null,
      tier: SubscriptionTier.PRO,
      transactionType: TransactionType.RECURRING,
      updatedAt: new Date(),
      userId: 'test-user-id',
    }

    const selfSubscription: Subscription = {
      cancelAtPeriodEnd: false,
      createdAt: new Date(),
      currentPeriodEnd: null,
      id: 'dcd97b94-7a25-4c12-af4d-99156621fb4b',
      isGift: false,
      metadata: null,
      status: SubscriptionStatus.TRIALING,
      stripeCustomerId: '',
      stripePriceId: '',
      stripeSubscriptionId: 'sub_1R35HBATtc1xLdxvToG0W0pT',
      tier: SubscriptionTier.PRO,
      transactionType: TransactionType.RECURRING,
      updatedAt: new Date(),
      userId: 'test-user-id',
    }

    const tx = createNodePrismaClient()
    vi.spyOn(tx.subscription, 'findMany').mockResolvedValue([giftSubscription, selfSubscription])

    const result = await getSubscription('test-user-id', tx)

    expect(result).not.toBeNull()
    expect(result?.giftDetails).toBeUndefined()
    expect(result?.stripeSubscriptionId).toBe('sub_1R35HBATtc1xLdxvToG0W0pT')
  })

  it('returns null when no subscriptions exist and grace period check fails', async () => {
    const tx = createNodePrismaClient()
    vi.spyOn(tx.subscription, 'findMany').mockResolvedValue([])

    const result = await getSubscription('test-user-id', tx)

    expect(result).toBeNull()
  })
})

describe(getSubscriptionTier, () => {
  it('keeps explicit internal Pro records without a price ID', () => {
    expect(getSubscriptionTier(null, SubscriptionStatus.ACTIVE)).toBe(SubscriptionTier.PRO)
  })

  it('does not grant Pro for an unknown active price', () => {
    expect(getSubscriptionTier('price_unknown', SubscriptionStatus.ACTIVE)).toBe(
      SubscriptionTier.FREE,
    )
  })
})

describe(getBillingSummaryInfo, () => {
  it('summarizes an active paid subscription with Stripe management', () => {
    const summary = getBillingSummaryInfo({
      cancelAtPeriodEnd: false,
      creditBalance: 0,
      currentPeriodEnd: new Date('2026-04-20T00:00:00.000Z'),
      formattedCreditBalance: '$0.00',
      inGracePeriod: false,
      status: SubscriptionStatus.ACTIVE,
      stripeCustomerId: 'cus_123',
      stripePriceId: 'price_123',
      stripeSubscriptionId: 'sub_123',
      tier: SubscriptionTier.PRO,
      transactionType: TransactionType.RECURRING,
    })

    expect(summary.headline).toBe('Your Pro plan is active')
    expect(summary.nextStepLabel).toBe('Renews')
    expect(summary.nextStepValue).toBe('April 20, 2026')
    expect(summary.canManageInStripe).toBeTruthy()
    expect(summary.portalButtonLabel).toBe('Open billing portal')
  })

  it('summarizes a payment issue with the right urgency', () => {
    const summary = getBillingSummaryInfo({
      cancelAtPeriodEnd: false,
      creditBalance: 0,
      currentPeriodEnd: new Date('2026-04-20T00:00:00.000Z'),
      formattedCreditBalance: '$0.00',
      inGracePeriod: false,
      status: SubscriptionStatus.PAST_DUE,
      stripeCustomerId: 'cus_123',
      stripePriceId: 'price_123',
      stripeSubscriptionId: 'sub_123',
      tier: SubscriptionTier.PRO,
      transactionType: TransactionType.RECURRING,
    })

    expect(summary.tone).toBe('error')
    expect(summary.statusLabel).toBe('Payment issue')
    expect(summary.portalButtonLabel).toBe('Update payment method')
  })

  it('summarizes complimentary access when grace-period access exists without Stripe', () => {
    const summary = getBillingSummaryInfo({
      cancelAtPeriodEnd: true,
      creditBalance: 0,
      currentPeriodEnd: new Date('2025-04-30T23:59:59.999Z'),
      formattedCreditBalance: '$0.00',
      inGracePeriod: true,
      status: SubscriptionStatus.TRIALING,
      stripeCustomerId: null,
      stripePriceId: null,
      stripeSubscriptionId: null,
      tier: SubscriptionTier.PRO,
      transactionType: TransactionType.RECURRING,
    })

    expect(summary.statusLabel).toBe('Complimentary access')
    expect(summary.canManageInStripe).toBeFalsy()
    expect(summary.portalSummaryLabel).toBe('No Stripe billing profile yet')
  })

  it('summarizes lifetime access without a Stripe portal dependency', () => {
    const summary = getBillingSummaryInfo({
      cancelAtPeriodEnd: false,
      creditBalance: 2500,
      currentPeriodEnd: new Date('2099-01-01T00:00:00.000Z'),
      formattedCreditBalance: '$25.00',
      inGracePeriod: false,
      status: SubscriptionStatus.ACTIVE,
      stripeCustomerId: null,
      stripePriceId: null,
      stripeSubscriptionId: null,
      tier: SubscriptionTier.PRO,
      transactionType: TransactionType.LIFETIME,
    })

    expect(summary.headline).toBe('You have lifetime access to Dotabod Pro')
    expect(summary.canManageInStripe).toBeFalsy()
    expect(summary.creditMessage).toContain('$25.00')
  })

  it('summarizes a canceled subscription — does not fall through to Free plan copy', () => {
    const summary = getBillingSummaryInfo({
      cancelAtPeriodEnd: false,
      creditBalance: 0,
      currentPeriodEnd: new Date('2026-03-01T00:00:00.000Z'),
      formattedCreditBalance: '$0.00',
      inGracePeriod: false,
      status: SubscriptionStatus.CANCELED,
      stripeCustomerId: 'cus_123',
      stripePriceId: 'price_123',
      stripeSubscriptionId: null,
      tier: SubscriptionTier.PRO,
      transactionType: TransactionType.RECURRING,
    })

    expect(summary.headline).toBe('Your subscription has been canceled')
    expect(summary.statusLabel).toBe('Canceled')
    expect(summary.tone).toBe('info')
    expect(summary.canManageInStripe).toBeTruthy()
  })

  it('summarizes an incomplete subscription with warning tone', () => {
    const summary = getBillingSummaryInfo({
      cancelAtPeriodEnd: false,
      creditBalance: 0,
      currentPeriodEnd: new Date('2026-04-01T00:00:00.000Z'),
      formattedCreditBalance: '$0.00',
      inGracePeriod: false,
      status: SubscriptionStatus.INCOMPLETE,
      stripeCustomerId: 'cus_123',
      stripePriceId: 'price_123',
      stripeSubscriptionId: 'sub_123',
      tier: SubscriptionTier.PRO,
      transactionType: TransactionType.RECURRING,
    })

    expect(summary.headline).toBe('Your payment is incomplete')
    expect(summary.statusLabel).toBe('Incomplete')
    expect(summary.tone).toBe('warning')
    expect(summary.canManageInStripe).toBeTruthy()
    expect(summary.portalButtonLabel).toBe('Update payment method')
  })

  it('summarizes an incomplete-expired subscription with error tone', () => {
    const summary = getBillingSummaryInfo({
      cancelAtPeriodEnd: false,
      creditBalance: 0,
      currentPeriodEnd: new Date('2026-03-01T00:00:00.000Z'),
      formattedCreditBalance: '$0.00',
      inGracePeriod: false,
      status: SubscriptionStatus.INCOMPLETE_EXPIRED,
      stripeCustomerId: 'cus_123',
      stripePriceId: 'price_123',
      stripeSubscriptionId: null,
      tier: SubscriptionTier.PRO,
      transactionType: TransactionType.RECURRING,
    })

    expect(summary.headline).toBe('Your subscription setup expired')
    expect(summary.statusLabel).toBe('Expired')
    expect(summary.tone).toBe('error')
  })

  it('summarizes an unpaid subscription with error tone and pay-invoice CTA', () => {
    const summary = getBillingSummaryInfo({
      cancelAtPeriodEnd: false,
      creditBalance: 0,
      currentPeriodEnd: new Date('2026-04-01T00:00:00.000Z'),
      formattedCreditBalance: '$0.00',
      inGracePeriod: false,
      status: SubscriptionStatus.UNPAID,
      stripeCustomerId: 'cus_123',
      stripePriceId: 'price_123',
      stripeSubscriptionId: 'sub_123',
      tier: SubscriptionTier.PRO,
      transactionType: TransactionType.RECURRING,
    })

    expect(summary.headline).toBe('Your invoice is unpaid')
    expect(summary.statusLabel).toBe('Unpaid')
    expect(summary.tone).toBe('error')
    expect(summary.canManageInStripe).toBeTruthy()
    expect(summary.portalButtonLabel).toBe('Pay invoice')
  })

  it('summarizes a paused subscription with warning tone', () => {
    const summary = getBillingSummaryInfo({
      cancelAtPeriodEnd: false,
      creditBalance: 0,
      currentPeriodEnd: new Date('2026-04-01T00:00:00.000Z'),
      formattedCreditBalance: '$0.00',
      inGracePeriod: false,
      status: SubscriptionStatus.PAUSED,
      stripeCustomerId: 'cus_123',
      stripePriceId: 'price_123',
      stripeSubscriptionId: 'sub_123',
      tier: SubscriptionTier.PRO,
      transactionType: TransactionType.RECURRING,
    })

    expect(summary.headline).toBe('Your subscription is paused')
    expect(summary.statusLabel).toBe('Paused')
    expect(summary.tone).toBe('warning')
    expect(summary.canManageInStripe).toBeTruthy()
    expect(summary.portalButtonLabel).toBe('Resume subscription')
  })
})
