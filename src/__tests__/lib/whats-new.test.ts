import { describe, expect, it } from 'vitest'

import {
  deepLinkLabel,
  entryToggleChecked,
  groupWhatsNewByDate,
  whatsNew,
  whatsNewSorted,
} from '@/lib/whats-new'
import type { WhatsNewEntry } from '@/lib/whats-new'

const CATEGORIES = ['chat', 'overlay', 'commands', 'pages', 'advanced', 'bets', 'mmr', 'stream']

const entry: WhatsNewEntry = {
  category: 'advanced',
  description: 'Manage your settings',
  id: 'settings',
  releaseDate: '2026-07-31',
  title: 'Settings',
}

describe('whatsNew registry', () => {
  it('starts with the newest public-facing release', () => {
    expect(whatsNewSorted[0]).toMatchObject({
      blogSlug: 'more-headroom-on-dotabod-servers',
      id: 'server-headroom',
      releaseDate: '2026-09-27',
    })
  })

  it('includes the July settings improvements as one release entry', () => {
    expect(whatsNew).toContainEqual(
      expect.objectContaining({
        id: 'clearer-match-start-settings',
        releaseDate: '2026-07-31',
      }),
    )
  })

  it('includes the August account-security fixes as one release entry', () => {
    expect(whatsNew).toContainEqual(
      expect.objectContaining({
        id: 'safer-account-settings',
        releaseDate: '2026-08-13',
      }),
    )
  })

  it('every entry has the required fields and a valid category', () => {
    for (const e of whatsNew) {
      expect(e.id).toBeTruthy()
      expect(e.title).toBeTruthy()
      expect(e.description).toBeTruthy()
      expect(CATEGORIES).toContain(e.category)
    }
  })

  it('uses valid release dates that are not in the future', () => {
    for (const { releaseDate } of whatsNew) {
      const time = new Date(releaseDate).getTime()
      expect(releaseDate).toMatch(/^\d{4}-\d{2}-\d{2}$/u)
      expect(Number.isNaN(time)).toBeFalsy()
      expect(time).toBeLessThanOrEqual(Date.now() + 86_400_000)
    }
  })

  it('uses a known tier when one is specified', () => {
    for (const e of whatsNew.filter(({ tier }) => tier !== undefined)) {
      expect(['FREE', 'PRO']).toContain(e.tier)
    }
  })

  it('identifies the setting controlled by each tri-state toggle', () => {
    for (const e of whatsNew.filter(
      ({ followsNewFeatureMaster }) => followsNewFeatureMaster === true,
    )) {
      expect(e.settingKey).toBeTruthy()
    }
  })

  it('gives the reader somewhere to go or something to see', () => {
    for (const e of whatsNew) {
      const actions = [e.demo, e.demoCommand, e.deepLink, e.blogSlug, e.command, e.settingKey]
      expect(actions.find((destination) => destination !== undefined)).toBeTruthy()
    }
  })

  it('includes only non-empty, unique paragraphs in the how-it-works expander', () => {
    const details = whatsNew.map((e) => e.details).filter((value) => value !== undefined)
    for (const paragraphs of details) {
      expect(paragraphs.length).toBeGreaterThan(0)
      for (const paragraph of paragraphs) {
        expect(paragraph.trim().length).toBeGreaterThan(0)
      }
      // The paragraph text doubles as the React key.
      expect(new Set(paragraphs).size).toBe(paragraphs.length)
    }
  })

  it('has unique ids', () => {
    const ids = whatsNew.map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('groups releases by date without changing newest-first order', () => {
    const entries = [
      { ...entry, id: 'new-a', releaseDate: '2026-08-25' },
      { ...entry, id: 'new-b', releaseDate: '2026-08-25' },
      { ...entry, id: 'old', releaseDate: '2026-07-31' },
    ]

    expect(groupWhatsNewByDate(entries)).toStrictEqual([
      { entries: [entries[0], entries[1]], releaseDate: '2026-08-25' },
      { entries: [entries[2]], releaseDate: '2026-07-31' },
    ])
  })
})

describe(entryToggleChecked, () => {
  const tri = { ...entry, followsNewFeatureMaster: true }

  it('tri-state follows the master toggle when the value is unset', () => {
    expect(entryToggleChecked(tri, null, true)).toBeTruthy()
    expect(entryToggleChecked(tri, null, false)).toBeFalsy()
    expect(entryToggleChecked(tri, undefined, true)).toBeTruthy()
  })

  it('tri-state explicit choice wins over the master', () => {
    expect(entryToggleChecked(tri, false, true)).toBeFalsy()
    expect(entryToggleChecked(tri, true, false)).toBeTruthy()
  })

  it('non-tri-state uses its own value', () => {
    expect(entryToggleChecked(entry, true, false)).toBeTruthy()
    expect(entryToggleChecked(entry, null, true)).toBeFalsy()
  })
})

const destinations = [
  { label: 'Open dashboard', path: '/dashboard' },
  { label: 'Open billing', path: '/dashboard/billing' },
  { label: 'Open commands', path: '/dashboard/commands' },
  { label: 'Open chat settings', path: '/dashboard/features/chat' },
  { label: 'Open advanced settings', path: '/dashboard/features/advanced' },
  { label: 'Open overlay settings', path: '/dashboard/features/overlay' },
  { label: 'Open help center', path: '/dashboard/help' },
]

describe(deepLinkLabel, () => {
  it.each(destinations)('names the destination $path', ({ path, label }) => {
    expect(deepLinkLabel({ path })).toBe(label)
  })

  it('humanizes the last path segment for an unknown destination', () => {
    expect(deepLinkLabel({ path: '/dashboard/something' })).toBe('Open something')
  })

  it('every real deep-link points at a known, explicitly-labeled destination', () => {
    const paths = destinations.map(({ path }) => path)
    const links = whatsNew.map((e) => e.deepLink).filter((link) => link !== undefined)
    for (const { path } of links) {
      expect(paths).toContain(path)
    }
  })
})
