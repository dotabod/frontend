import { settingsMetadata } from '@/lib/settings-metadata'
import type { SettingMetadata } from '@/lib/settings-metadata'

import { filterNav, isExternalNavItem, navConfig } from './navigation'
import type { NavIcon } from './navigation'

interface NavSearchItem {
  key: string
  label: string
  description: string
  searchTerms: string[]
  category: 'navigation'
  page: { path: string; section?: string }
  icon?: NavIcon
  external: boolean
}

export type SearchResult = SettingMetadata | NavSearchItem
export const isNavResult = (item: SearchResult): item is NavSearchItem =>
  item.category === 'navigation'

const indexEntry = (item: SearchResult) => ({
  description: item.description.toLowerCase(),
  item,
  key: item.key.toLowerCase(),
  label: item.label.toLowerCase(),
  text: [item.label, item.description, ...item.searchTerms, item.key].join(' ').toLowerCase(),
})

type IndexedEntry = ReturnType<typeof indexEntry>

const indexNavigation = (isAdmin: boolean, isImpersonating: boolean) => {
  const opts = { isAdmin, isImpersonating }
  const items = [
    ...filterNav(navConfig.primary, opts),
    ...filterNav(navConfig.bottom, opts).flatMap((item) => item.children ?? [item]),
    ...filterNav(navConfig.account, opts),
    ...filterNav(navConfig.help, opts),
  ]
  const entries: IndexedEntry[] = []
  for (const item of items) {
    if (item.href !== undefined && item.href !== '') {
      entries.push(
        indexEntry({
          category: 'navigation',
          description: '',
          external: isExternalNavItem(item),
          icon: item.icon,
          key: item.href,
          label: item.name,
          page: { path: item.href },
          searchTerms: [item.name.toLowerCase(), ...(item.searchTerms ?? [])],
        }),
      )
    }
  }
  return entries
}

// Only the navigation entries vary by role. Keep a single shared copy of the
// much larger settings index regardless of the number of users and searches.
const settings = settingsMetadata.map(indexEntry)
const userNavigation = indexNavigation(false, false)
const adminNavigation = indexNavigation(true, false)
const impersonatingNavigation = indexNavigation(false, true)

// Impersonators can't open Setup, so leave out settings that live there.
const impersonatingPaths = new Set(impersonatingNavigation.map(({ item }) => item.page.path))
const impersonatingSettings = settings.filter(({ item }) =>
  impersonatingPaths.has(item.page.path.split('?')[0]),
)

// Tolerates typos: the characters appear in order with at most one skipped between each.
const isFuzzyMatch = (text: string, query: string) => {
  if (query.length < 4) {
    return false
  }
  let start = text.indexOf(query[0])
  while (start !== -1) {
    let previous = start
    let matched = 1
    while (matched < query.length) {
      const next = text.indexOf(query[matched], previous + 1)
      if (next === -1 || next - previous > 2) {
        break
      }
      previous = next
      matched += 1
    }
    if (matched === query.length) {
      return true
    }
    start = text.indexOf(query[0], start + 1)
  }
  return false
}

const matchScore = (text: string, query: string, exact: number, partial: number) => {
  if (text === query) {
    return exact
  }
  return text.includes(query) ? partial : 0
}

const scoreEntry = (entry: IndexedEntry, query: string, words: string[]) => {
  // Most entries never match. Reject them before walking every search term.
  if (!entry.text.includes(query)) {
    // "overlay translate" still matches when the words aren't adjacent.
    return words.length > 1 && words.every((word) => entry.text.includes(word)) ? 10 : 0
  }
  let score = matchScore(entry.label, query, 100, 50)
  if (entry.key.includes(query)) {
    score += 30
  }
  if (entry.description.includes(query)) {
    score += 20
  }
  for (const term of entry.item.searchTerms) {
    score += matchScore(term, query, 40, 15)
  }
  return score
}

const rankResults = (entries: IndexedEntry[], query: string) => {
  const words = query.split(/\s+/u)
  // Pages can be listed in more than one nav region. Keep the first.
  const seen = new Set<string>()
  const ranked: { item: SearchResult; score: number }[] = []
  for (const entry of entries) {
    const { item } = entry
    const score = scoreEntry(entry, query, words)
    if (score > 0 && !seen.has(item.key)) {
      seen.add(item.key)
      ranked.push({ item, score })
    }
  }
  return ranked.toSorted((a, b) => b.score - a.score).map(({ item }) => item)
}

export const searchSettings = (query: string, isAdmin: boolean, isImpersonating: boolean) => {
  const pages: SearchResult[] = []
  const results: SearchResult[] = []
  const normalized = query.trim().toLowerCase()
  if (normalized) {
    const navigation = isAdmin ? adminNavigation : userNavigation
    const entries = isImpersonating
      ? [...impersonatingNavigation, ...impersonatingSettings]
      : [...navigation, ...settings]
    const ranked = rankResults(entries, normalized)
    // Only guess at typos when nothing matched what was typed.
    const matches =
      ranked.length > 0
        ? ranked
        : entries.flatMap(({ item, text }) => (isFuzzyMatch(text, normalized) ? [item] : []))
    for (const item of matches) {
      if (isNavResult(item)) {
        pages.push(item)
      } else {
        results.push(item)
      }
    }
  }
  return { ordered: [...pages, ...results], pages, results }
}
