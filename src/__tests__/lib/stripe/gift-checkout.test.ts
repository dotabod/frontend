import { describe, expect, it } from 'vitest'

import { getGiftDuration, getGiftTextValidationError } from '@/lib/stripe/gift-checkout'

describe(getGiftDuration, () => {
  it('derives the configured gift billing period from its price ID', () => {
    expect(
      getGiftDuration('price_annual', {
        annual: 'price_annual',
        lifetime: 'price_lifetime',
      }),
    ).toBe('annual')
    expect(
      getGiftDuration('price_lifetime', {
        annual: 'price_annual',
        lifetime: 'price_lifetime',
      }),
    ).toBe('lifetime')
    expect(
      getGiftDuration('price_monthly', {
        annual: 'price_annual',
        lifetime: 'price_lifetime',
      }),
    ).toBe('monthly')
  })
})

const isProfane = async (text: string) => await Promise.resolve(text === 'bad')

describe(getGiftTextValidationError, () => {
  it('identifies which profane gift field must be rejected', async () => {
    await expect(
      getGiftTextValidationError({ giftMessage: 'bad', giftSenderName: 'sender' }, isProfane),
    ).resolves.toBe('message')
    await expect(
      getGiftTextValidationError({ giftMessage: 'message', giftSenderName: 'bad' }, isProfane),
    ).resolves.toBe('senderName')
    await expect(
      getGiftTextValidationError({ giftMessage: 'message', giftSenderName: '' }, isProfane),
    ).resolves.toBeUndefined()
  })
})
