import { describe, expect, it } from 'vitest'

import { getChallengeEndDate } from '@/lib/win-loss-challenge'

describe(getChallengeEndDate, () => {
  it('crosses month and leap-day boundaries in UTC', () => {
    expect(getChallengeEndDate('2028-02-28', 2)).toBe('2028-03-01')
    expect(getChallengeEndDate('2026-12-31', 1)).toBe('2027-01-01')
  })

  it.each([null, '', 'invalid', '2026-02-30', '9999-12-31'])(
    'rejects an invalid or overflowing date: %s',
    (date) => {
      expect(getChallengeEndDate(date, 30)).toBeNull()
    },
  )

  it.each([null, Number.NaN, Infinity, -1, 0, 1.5, 366])(
    'rejects an invalid duration: %s',
    (days) => {
      expect(getChallengeEndDate('2026-11-23', days)).toBeNull()
    },
  )
})
