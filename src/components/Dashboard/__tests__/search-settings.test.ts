import { describe, expect, it } from 'vitest'

import { searchSettings } from '../search-settings'

describe(searchSettings, () => {
  it('deduplicates the help destination and ranks navigation ahead of settings', () => {
    const { ordered, pages } = searchSettings('help center', false, false)
    expect(pages).toHaveLength(1)
    expect(ordered[0].page.path).toBe('/dashboard/help')
    const chat = searchSettings('chat', false, false)
    expect(chat.ordered[0].category).toBe('navigation')
    expect(chat.results.length).toBeGreaterThan(0)
    expect(chat.ordered).toHaveLength(10)
  })

  it('applies the menu permissions to administrator and impersonator searches', () => {
    const manage = 'Manage Channel'
    expect(searchSettings(manage, false, false).pages).toHaveLength(0)
    expect(searchSettings(manage, true, false).pages[0].page.path).toBe(
      '/dashboard/admin/manage-channel',
    )
    expect(searchSettings(manage, true, true).pages).toHaveLength(0)
    expect(searchSettings('Billing', false, true).pages).toHaveLength(0)
  })

  it('finds the same section by exact label, synonym or close character sequence', () => {
    for (const query of ['Stream Delay', 'latency', 'stram delay']) {
      const { results } = searchSettings(query, false, false)
      expect(results[0].page.section).toBe('stream-delay')
    }
  })
})
