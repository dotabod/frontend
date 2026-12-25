import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  checkoutAction,
  checkoutUrl,
  currentSelection,
  isNewCardSubscription,
} from '@/components/Plan/checkout'
import { getPriceId } from '@/utils/subscription'

const card = { method: 'card', period: 'monthly' } as const
const paypal = { method: 'paypal', period: 'annual' } as const
const crypto = { method: 'crypto', period: 'monthly' } as const
const lifetime = { method: 'card', period: 'lifetime' } as const

const subscription = {
  metadata: null,
  status: 'ACTIVE',
  stripePriceId: null,
  stripeSubscriptionId: 'sub_card',
  transactionType: 'RECURRING',
} as const

describe(currentSelection, () => {
  it('recognizes a shared Stripe price as card unless the subscription signals crypto', () => {
    expect(currentSelection(subscription)).toStrictEqual(card)
    expect(
      currentSelection({ ...subscription, metadata: { isCryptoPayment: true } }),
    ).toStrictEqual(crypto)
    expect(
      currentSelection({ ...subscription, metadata: { isCryptoPayment: 'true' } }),
    ).toStrictEqual(crypto)
    expect(
      currentSelection({ ...subscription, stripeSubscriptionId: 'crypto_test' }),
    ).toStrictEqual(crypto)
  })

  it('restores an annual PayPal plan even when there is no Stripe price ID', () => {
    expect(
      currentSelection({
        ...subscription,
        metadata: { priceType: 'annual' },
        stripeSubscriptionId: 'paypal_test',
      }),
    ).toStrictEqual(paypal)
  })

  it('keeps past-due Stripe accounts in billing and skips canceled and complimentary subscriptions', () => {
    expect(currentSelection({ ...subscription, status: 'PAST_DUE' })).toStrictEqual(card)
    expect(currentSelection({ ...subscription, status: 'CANCELED' })).toBeNull()
    expect(currentSelection({ ...subscription, stripeSubscriptionId: null })).toBeNull()
    expect(currentSelection({ ...subscription, transactionType: 'LIFETIME' })).toStrictEqual(
      lifetime,
    )
  })
})

describe(checkoutAction, () => {
  it('prevents duplicate purchases for current plans and allows early crypto renewal', () => {
    expect(checkoutAction('PRO', card, card)).toBe('manage-card')
    expect(checkoutAction('PRO', paypal, paypal)).toBe('manage-paypal')
    expect(checkoutAction('PRO', crypto, crypto)).toBe('pay-invoice')
    expect(checkoutAction('PRO', lifetime, paypal)).toBe('lifetime')
    expect(checkoutAction('FREE', lifetime, card)).toBe('dashboard')
  })

  it('checks changes before leaving the page and keeps card period changes in the portal', () => {
    expect(checkoutAction('PRO', card, crypto)).toBe('change')
    expect(checkoutAction('PRO', crypto, card)).toBe('change')
    expect(checkoutAction('PRO', crypto, { ...crypto, period: 'annual' })).toBe('change')
    expect(checkoutAction('PRO', paypal, lifetime)).toBe('change')
    expect(checkoutAction('PRO', card, { ...card, period: 'annual' })).toBe('manage-card')
  })

  it('offers only lifetime while a canceled PayPal plan has paid time left', async () => {
    const paidUntil = new Date('2027-01-01T00:00:00Z')
    for (const selection of [card, paypal, crypto]) {
      expect(checkoutAction('PRO', paypal, selection, paidUntil)).toBe('paid-time-left')
    }
    expect(checkoutAction('PRO', paypal, lifetime, paidUntil)).toBe('change')
    await expect(checkoutUrl('paid-time-left', paypal, 'member')).resolves.toBe('/dashboard')
  })

  it('limits trial offers to new recurring card purchases', () => {
    expect(isNewCardSubscription(checkoutAction('PRO', null, card), card)).toBeTruthy()
    expect(isNewCardSubscription('subscribe', { ...card, period: 'annual' })).toBeTruthy()
    expect(isNewCardSubscription('change', card)).toBeFalsy()
    expect(isNewCardSubscription('manage-card', card)).toBeFalsy()
  })

  it('excludes other providers and lifetime access from trial offers', () => {
    expect(isNewCardSubscription('subscribe', crypto)).toBeFalsy()
    expect(isNewCardSubscription('subscribe', paypal)).toBeFalsy()
    expect(isNewCardSubscription('subscribe', lifetime)).toBeFalsy()
  })
})

describe(checkoutUrl, () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('keeps PayPal independent of Stripe price IDs', async () => {
    const url = 'https://www.paypal.com/approval'
    const request = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ url }))
    await expect(checkoutUrl('subscribe', paypal, 'member')).resolves.toBe(url)
    await expect(checkoutUrl('manage-paypal', paypal, 'member')).resolves.toBe(
      'https://www.paypal.com/myaccount/autopay/',
    )
    expect(request).toHaveBeenCalledExactlyOnceWith(
      '/api/paypal/create-checkout',
      expect.objectContaining({ body: JSON.stringify({ period: 'annual' }) }),
    )
  })

  it('uses the selected checkout method for a crypto change and its own endpoint to pay early', async () => {
    const url = 'https://nowpayments.io/invoice'
    const request = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ url }))
      .mockResolvedValueOnce(Response.json({ url }))
    await expect(checkoutUrl('change', crypto, 'member')).resolves.toBe(url)
    expect(request).toHaveBeenCalledWith(
      '/api/stripe/create-checkout',
      expect.objectContaining({
        body: JSON.stringify({
          paymentMethod: 'crypto',
          priceId: getPriceId('PRO', 'monthly', true),
          userId: 'member',
        }),
      }),
    )
    await expect(checkoutUrl('pay-invoice', crypto, 'member')).resolves.toBe(url)
    expect(request).toHaveBeenLastCalledWith('/api/stripe/crypto-invoice', { method: 'POST' })
  })

  it('rejects missing or insecure payment links and failed portal requests', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(Response.json({ url: 'http://example.test/checkout' }))
      .mockResolvedValueOnce(Response.json({}, { status: 500 }))
    await expect(checkoutUrl('subscribe', card, 'member')).rejects.toThrow(/URL/iu)
    await expect(checkoutUrl('subscribe', paypal, 'member')).rejects.toThrow('Invalid payment URL')
    await expect(checkoutUrl('manage-card', card, 'member')).rejects.toThrow(
      'Could not open billing',
    )
  })
})
