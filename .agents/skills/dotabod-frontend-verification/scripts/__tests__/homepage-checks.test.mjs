import { describe, expect, it } from 'vitest'

import { checkNavigation, checkPricing } from '../homepage-checks.mjs'

const links = ['/streamers', '/#pricing', '/blog', '/whats-new', '/gift', '/contact']
const mobile = {
  header: [...links, '/dashboard'],
  footer: [...links, '/privacy-policy'],
  expanded: true,
  width: 320,
  documentWidth: 320,
}
const pricing = {
  hash: '#pricing',
  titleVisible: true,
  menuClosed: true,
  selected: 'annual',
  annualPrice: true,
  labels: ['monthly', 'annual', 'lifetime'].map((period, i) => ({
    period,
    left: 10 + i * 100,
    right: 110 + i * 100,
  })),
  width: 320,
  documentWidth: 320,
}

describe('homepage browser audit', () => {
  it('accepts the desktop header and expanded mobile panel with extra footer links', () => {
    expect(checkNavigation(mobile, true)).toEqual([])
    expect(checkNavigation({ ...mobile, header: links, expanded: false }, false)).toEqual([])
    expect(checkPricing(pricing)).toEqual([])
  })

  it('rejects a missing destination even when both menus drift together', () => {
    const missing = links.filter((link) => link !== '/gift')
    expect(checkNavigation({ ...mobile, header: missing, footer: missing }, true)).toEqual([
      'header missing /gift',
      'footer missing /gift',
      'mobile menu missing /dashboard',
    ])
  })

  it('rejects a hash-only jump, a stale mobile menu and a stale monthly price', () => {
    expect(
      checkPricing({ ...pricing, titleVisible: false, menuClosed: false, annualPrice: false }),
    ).toEqual([
      'pricing heading outside viewport',
      'mobile menu stayed open',
      'annual price missing',
    ])
  })

  it('detects a clipped radio even when overflow is hidden by its parent', () => {
    const labels = pricing.labels.map((label) => ({ ...label, right: label.right + 20 }))
    expect(checkPricing({ ...pricing, labels })).toContain('lifetime outside viewport')
  })

  it('rejects a missing radio or page-level overflow', () => {
    expect(
      checkPricing({ ...pricing, labels: pricing.labels.slice(1), documentWidth: 321 }),
    ).toEqual(['horizontal overflow', 'monthly outside viewport'])
  })
})
