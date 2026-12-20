import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { aggregateGiftDuration, calculateGiftEndDate } from '@/lib/gift-subscription'

describe(calculateGiftEndDate, () => {
  it.each([
    ['monthly', 1, '2023-06-15', '2023-07-15'],
    ['monthly', 3, '2023-06-15', '2023-09-15'],
    ['annual', 1, '2023-06-15', '2024-06-15'],
    ['annual', 2, '2023-06-15', '2025-06-15'],
    ['lifetime', 1, '2023-06-15', '2123-06-15'],
    ['monthly', 1, '2023-01-31', '2023-02-28'],
    ['monthly', 1, '2024-01-31', '2024-02-29'],
    ['monthly', 1, '2023-03-30', '2023-04-30'],
    ['monthly', 1, '2023-03-31', '2023-04-30'],
  ] as const)('applies %s x %i at %s', (type, quantity, start, expected) => {
    const original = new Date(start)
    expect(calculateGiftEndDate(type, quantity, original)).toStrictEqual(new Date(expected))
    expect(original).toStrictEqual(new Date(start))
  })
})

describe(aggregateGiftDuration, () => {
  const now = new Date('2023-06-15T12:00:00Z')

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(now)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('extends an existing expiration date', () => {
    const existing = new Date('2023-08-15T00:00:00Z')
    expect(aggregateGiftDuration('monthly', 3, existing)).toStrictEqual(new Date('2023-11-15'))
  })

  it.each([null, new Date('2023-05-15')])('starts from today for expiration %o', (expiration) => {
    expect(aggregateGiftDuration('monthly', 2, expiration, now)).toStrictEqual(
      new Date('2023-08-15T12:00:00Z'),
    )
  })

  it('starts a lifetime gift from the current date even with time remaining', () => {
    expect(aggregateGiftDuration('lifetime', 1, new Date('2023-08-15'))).toStrictEqual(
      new Date('2123-06-15T12:00:00Z'),
    )
  })

  it('preserves an existing lifetime gift', () => {
    const lifetime = new Date('2120-02-15')
    expect(aggregateGiftDuration('monthly', 3, lifetime)).toStrictEqual(lifetime)
  })

  it('extends the provided grace period end without losing the time of day', () => {
    const graceEnd = new Date('2025-04-30T23:59:59.999Z')
    expect(aggregateGiftDuration('monthly', 3, null, graceEnd).toISOString()).toBe(
      '2025-07-30T23:59:59.999Z',
    )
  })
})
