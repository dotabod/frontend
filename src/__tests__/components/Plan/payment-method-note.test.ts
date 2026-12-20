import { describe, expect, it } from 'vitest'

import { noteFor } from '@/components/Plan/payment-method-note'

describe(noteFor, () => {
  it('distinguishes automatic payments from manual crypto renewals', () => {
    expect(noteFor('card', 'monthly')).toContain('automatically every month')
    expect(noteFor('paypal', 'annual')).toContain('automatically every year')
    expect(noteFor('paypal', 'annual')).toContain('No free trial')
    expect(noteFor('crypto', 'monthly')).toContain('new invoice each month')
    expect(noteFor('crypto', 'annual')).toContain('No automatic charges or free trial')
  })

  it.each(['card', 'paypal', 'crypto'] as const)('explains one-time %s payments', (method) => {
    expect(noteFor(method, 'lifetime')).toBe('One payment for lifetime access. No renewal.')
  })
})
