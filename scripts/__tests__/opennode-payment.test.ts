import { describe, expect, it } from 'vitest'

import { parseOpenNodeArgs, paymentMetadata } from '../lib/opennode-payment'

describe('OpenNode payment commands', () => {
  it('uses discovery when no charge or invoice was specified', () => {
    expect(parseOpenNodeArgs([])).toMatchObject({ dryRun: false, lookup: null })
    expect(parseOpenNodeArgs(['--dry-run'])).toMatchObject({ dryRun: true, lookup: null })
  })

  it('preserves dry-run mode before or after the invoice ID', () => {
    const expected = { dryRun: true, lookup: { stripeInvoiceId: 'in_test' } }
    expect(parseOpenNodeArgs(['--dry-run', 'in_test'])).toMatchObject(expected)
    expect(parseOpenNodeArgs(['in_test', '--dry-run'])).toMatchObject(expected)
  })

  it('selects the charge ID over a positional invoice and keeps both for diagnostics', () => {
    const args = ['--charge-id', 'charge_test', '--dry-run', 'in_test']
    expect(parseOpenNodeArgs(args)).toStrictEqual({
      chargeId: 'charge_test',
      dryRun: true,
      invoiceId: 'in_test',
      lookup: { openNodeChargeId: 'charge_test' },
    })
  })
})

describe('OpenNode recovery metadata', () => {
  it('retains nested payment details when recording a recovery', () => {
    const metadata = { details: { attempts: [1, 2], note: null }, recoveryScriptRan: false }
    expect({ ...paymentMetadata(metadata), recoveryScriptRan: true }).toStrictEqual({
      details: { attempts: [1, 2], note: null },
      recoveryScriptRan: true,
    })
    expect(metadata).toMatchObject({ recoveryScriptRan: false })
  })

  it('preserves the enumerable entries of non-object JSON values', () => {
    expect(paymentMetadata(null)).toStrictEqual({})
    expect(paymentMetadata(false)).toStrictEqual({})
    expect(paymentMetadata(123)).toStrictEqual({})
    expect(paymentMetadata('ab')).toStrictEqual({ 0: 'a', 1: 'b' })
    expect(paymentMetadata(['a', { id: 2 }])).toStrictEqual({ 0: 'a', 1: { id: 2 } })
  })
})
