import { describe, expect, it } from 'vitest'

import CommandDetail from '../command-detail'
import { searchSettings } from '../search-settings'

const keysFor = (query: string) =>
  searchSettings(query, false, false).ordered.map((item) => item.key)

describe(searchSettings, () => {
  it('deduplicates the help destination and ranks navigation ahead of settings', () => {
    const { ordered, pages } = searchSettings('help center', false, false)
    expect(pages).toHaveLength(1)
    expect(ordered[0].page.path).toBe('/dashboard/help')
    const chat = searchSettings('chat', false, false)
    expect(chat.ordered[0].category).toBe('navigation')
    expect(chat.results.length).toBeGreaterThan(0)
  })

  it('applies the menu permissions to administrator and impersonator searches', () => {
    const manage = 'Manage Channel'
    const adminPath = '/dashboard/admin/manage-channel'
    expect(keysFor(manage)).not.toContain(adminPath)
    expect(searchSettings(manage, true, false).pages[0].page.path).toBe(adminPath)
    expect(searchSettings(manage, true, true).pages).toHaveLength(0)
    expect(searchSettings('Billing', false, true).pages).toHaveLength(0)
  })

  it('hides settings on the setup page from impersonators', () => {
    expect(searchSettings('7tv emotes', false, false).results).toHaveLength(1)
    expect(searchSettings('7tv emotes', false, true).results).toHaveLength(0)
  })

  it('finds the same section by exact label, synonym or close character sequence', () => {
    for (const query of ['Stream Delay', 'latency', 'stram delay']) {
      const { results } = searchSettings(query, false, false)
      expect(results[0].page.section).toBe('stream-delay')
    }
  })

  it('ranks the translation settings first for "translate"', () => {
    expect(keysFor('translate').slice(0, 3).toSorted()).toStrictEqual([
      'autoTranslate',
      'translateOnOverlay',
      'translationLanguage',
    ])
  })

  it.each([
    ['spotify', 'lastFmUsername'],
    ['refund', 'discardZeroBets'],
    ['opacity', 'minimap-opacity'],
    ['minimum rank', 'rankOnly'],
    ['auto commands', 'autoCommandsOnMatchStart'],
    ['subscription', '/dashboard/billing'],
    ['  Translate ', 'autoTranslate'],
    ['overlay translate', 'translateOnOverlay'],
    ['trnslate', 'autoTranslate'],
  ])('finds "%s"', (query, key) => {
    expect(keysFor(query)).toContain(key)
  })

  it('returns nothing for blank or unrelated queries', () => {
    expect(keysFor('   ')).toStrictEqual([])
    expect(keysFor('zzzzqqqq')).toStrictEqual([])
  })

  it('finds every command by title, name and alias', () => {
    const missing = Object.entries(CommandDetail).flatMap(([key, { alias = [], cmd, title }]) =>
      [title, cmd.split(' ')[0], ...alias.map((name) => `!${name}`)].flatMap((query) =>
        query !== '' && !keysFor(query).includes(key) ? [`${key}: ${query}`] : [],
      ),
    )
    expect(missing).toStrictEqual([])
  })
})
