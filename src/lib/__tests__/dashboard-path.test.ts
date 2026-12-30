import { describe, expect, it } from 'vitest'

import { isDashboardPath } from '../dashboard-path'

describe(isDashboardPath, () => {
  it.each([
    ['/dashboard', true],
    ['/dashboard/billing', true],
    ['/dashboard_guy', false],
    ['/dashboardfan/matches', false],
    ['/', false],
  ])('answers for %s with %s', (path, expected) => {
    expect(isDashboardPath(path)).toBe(expected)
  })
})
