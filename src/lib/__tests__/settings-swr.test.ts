import { describe, expect, it } from 'vitest'

import { settingsPath } from '@/lib/settings-swr'

describe(settingsPath, () => {
  it.each([
    ['/overlay/made-up-id', 'made-up-id', '/api/settings?id=made-up-id'],
    ['/overlay', undefined, '/api/settings'],
    ['/dashboard/features', undefined, '/api/settings'],
    ['/', undefined, null],
    ['/overlayfan', undefined, null],
    ['/dashboard_guy/matches', undefined, null],
  ])('reads the settings %s needs', (pathname, userId, expected) => {
    expect(settingsPath(pathname, userId)).toBe(expected)
  })
})
