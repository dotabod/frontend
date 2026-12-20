import crypto from 'node:crypto'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { isNowPaymentsConfirmed, sortObject, verifyNowPaymentsSignature } from '@/lib/nowpayments'

const sign = function sign(
  body: Parameters<typeof verifyNowPaymentsSignature>[0],
  secret = 'test-ipn-secret',
): string {
  return crypto
    .createHmac('sha512', secret)
    .update(JSON.stringify(sortObject(body)))
    .digest('hex')
}

describe(verifyNowPaymentsSignature, () => {
  beforeEach(() => {
    vi.stubEnv('NOWPAYMENTS_API_KEY', 'test-api-key')
    vi.stubEnv('NOWPAYMENTS_IPN_SECRET', 'test-ipn-secret')
  })

  it('accepts a valid signature', () => {
    const body = {
      order_id: 'in_test_1',
      pay_amount: 12.5,
      pay_currency: 'usdttrc20',
      payment_id: 123,
      payment_status: 'finished',
    }
    const sig = sign(body)
    expect(verifyNowPaymentsSignature(body, sig)).toBeTruthy()
  })

  it('rejects a tampered body', () => {
    const body = {
      order_id: 'in_test_1',
      payment_id: 123,
      payment_status: 'finished',
    }
    const sig = sign(body)
    const tampered = { ...body, payment_status: 'failed' }
    expect(verifyNowPaymentsSignature(tampered, sig)).toBeFalsy()
  })

  it.each([[undefined], [['sig1', 'sig2']]])(
    'rejects a missing or array-valued signature header (%j)',
    (signature) => {
      expect(verifyNowPaymentsSignature({ payment_id: 1 }, signature)).toBeFalsy()
    },
  )

  it('rejects a signature signed with a different secret', () => {
    const body = { payment_id: 123, payment_status: 'finished' }
    const sig = sign(body, 'wrong-secret')
    expect(verifyNowPaymentsSignature(body, sig)).toBeFalsy()
  })

  it('is order-independent within nested objects', () => {
    const currency = { currency: 'btc' }
    const a = { fee: { ...currency, depositFee: 0.1 }, payment_id: 1 }
    const b = { fee: { depositFee: 0.1, ...currency }, payment_id: 1 }
    const sig = sign(a)
    expect(verifyNowPaymentsSignature(b, sig)).toBeTruthy()
  })
})

describe(isNowPaymentsConfirmed, () => {
  it('returns true for finished', () => {
    expect(isNowPaymentsConfirmed('finished')).toBeTruthy()
  })

  it.each(['confirmed', 'waiting', 'partially_paid', 'failed', null, undefined])(
    'returns false for %s',
    (status) => {
      expect(isNowPaymentsConfirmed(status)).toBeFalsy()
    },
  )
})
