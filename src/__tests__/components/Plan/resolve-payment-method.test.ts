import { describe, expect, it } from 'vitest'

import {
  isRussianLocale,
  resolvePaymentMethod,
  restoredSelection,
  signInCallback,
} from '@/components/Plan/resolve-payment-method'

const base = {
  cryptoEnabled: true,
  paypalEnabled: true,
  userPicked: null,
} as const

describe(isRussianLocale, () => {
  it.each(['ru', 'ru-RU', 'RU-ru', 'ru_RU'])('treats %s as Russian', (locale) => {
    expect(isRussianLocale(locale)).toBeTruthy()
  })

  it.each(['en', 'en-US', 'uk-UA', 'rue', '', null, undefined])(
    'does not treat %s as Russian',
    (locale) => {
      expect(isRussianLocale(locale)).toBeFalsy()
    },
  )

  it('matches when any of the locales is Russian', () => {
    expect(isRussianLocale('en', 'ru-RU')).toBeTruthy()
    expect(isRussianLocale('', null)).toBeFalsy()
  })
})

describe(resolvePaymentMethod, () => {
  it('defaults to card for a new subscription', () => {
    expect(resolvePaymentMethod(base)).toBe('card')
  })

  it.each(['crypto', 'paypal'] as const)(
    'keeps an existing %s plan unless the user chooses a method',
    (current) => {
      expect(resolvePaymentMethod({ ...base, current })).toBe(current)
      expect(resolvePaymentMethod({ ...base, current, userPicked: 'card' })).toBe('card')
    },
  )

  it('only offers enabled methods, even for a previous pick or subscription', () => {
    expect(
      resolvePaymentMethod({
        ...base,
        current: 'crypto',
        paypalEnabled: false,
        userPicked: 'paypal',
      }),
    ).toBe('crypto')
    expect(resolvePaymentMethod({ ...base, cryptoEnabled: false, current: 'crypto' })).toBe('card')
  })
})

describe(restoredSelection, () => {
  it.each(['monthly', 'annual', 'lifetime'] as const)(
    'preserves every explicit payment choice for %s through Twitch sign-in',
    (period) => {
      for (const method of ['card', 'crypto', 'paypal'] as const) {
        const selection = { method, period }
        const callback = new URL(signInCallback('PRO', selection), 'https://example.test')
        expect(callback.pathname).toBe('/dashboard/billing')
        const query = Object.fromEntries(callback.searchParams)
        expect(restoredSelection(query, 'PRO')).toStrictEqual(selection)
        expect(restoredSelection(query, 'FREE')).toBeNull()
      }
    },
  )

  it('recognizes existing callback URLs while ignoring payment status and malformed callbacks', () => {
    const callback = { period: 'annual', plan: 'PRO' }
    expect(restoredSelection(callback, 'PRO')).toStrictEqual({ method: 'card', period: 'annual' })
    expect(restoredSelection({ crypto: 'true' }, 'PRO')).toBeNull()
    expect(restoredSelection({ ...callback, period: 'other' }, 'PRO')).toBeNull()
    expect(restoredSelection({ ...callback, paypal: ['true', 'false'] }, 'PRO')).toBeNull()
    expect(restoredSelection({ ...callback, crypto: 'true', paypal: 'true' }, 'PRO')).toBeNull()
  })
})
