import { describe, expect, it } from 'vitest'

import { formatMonthYear } from '@/utils/format-date'
import { formatCount } from '@/utils/format-number'

// Profile and streamer pages render these on the server and again in the visitor's browser,
// so the output must not depend on the browser's locale or time zone.
describe(formatCount, () => {
  it('groups thousands the same way whatever the browser locale', () => {
    expect(formatCount(8507)).toBe('8,507')
    expect(formatCount(12_000)).toBe('12,000')
    expect(formatCount(0)).toBe('0')
  })
})

describe(formatMonthYear, () => {
  it('uses the UTC month, so a date near midnight does not shift by time zone', () => {
    expect(formatMonthYear('2024-02-01T00:30:00.000Z')).toBe('February 2024')
    expect(formatMonthYear(new Date('2024-01-31T23:30:00.000Z'))).toBe('January 2024')
  })
})
