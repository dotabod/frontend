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
          searchTerms: [item.name.toLowerCase()],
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

const fuzzyBonus = (text: string, query: string) => {
  if (query.length < 4) {
    return 0
  }
  // Matches allow one intervening character at most. Jump straight to each
  // candidate rather than scanning the entire description for each letter.
  let previous = -1
  let matched = 0
  while (matched < query.length) {
    const next = text.indexOf(query[matched], previous + 1)
    if (next === -1) {
      return 0
    }
    if (matched === 0 || next - previous <= 2) {
      matched += 1
    } else {
      matched = text[next] === query[0] ? 1 : 0
    }
    previous = next
  }
  return 5
}

const matchScore = (text: string, query: string, exact: number, partial: number) => {
  if (text === query) {
    return exact
  }
  return text.includes(query) ? partial : 0
}

const scoreEntry = (entry: IndexedEntry, query: string) => {
  const bonus = fuzzyBonus(entry.text, query)
  // Most entries never match. Reject them before walking every individual
  // search term, while preserving the score of pure fuzzy matches.
  if (!entry.text.includes(query)) {
    return bonus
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
  return score + bonus
}

const rankResults = (navigation: IndexedEntry[], query: string) => {
  const seen = new Set<string>()
  const ranked: { item: SearchResult; score: number }[] = []
  for (const index of [navigation, settings]) {
    for (const entry of index) {
      const { item } = entry
      const score = scoreEntry(entry, query)
      if (score > 0 && !seen.has(item.key)) {
        seen.add(item.key)
        ranked.push({ item, score })
      }
    }
  }
  return ranked.toSorted((a, b) => b.score - a.score).slice(0, 10)
}

export const searchSettings = (query: string, isAdmin: boolean, isImpersonating: boolean) => {
  const pages: SearchResult[] = []
  const results: SearchResult[] = []
  if (query.trim()) {
    const normalized = query.toLowerCase()
    const navigation = isAdmin ? adminNavigation : userNavigation
    const ranked = rankResults(isImpersonating ? impersonatingNavigation : navigation, normalized)
    for (const { item } of ranked) {
      if (isNavResult(item)) {
        pages.push(item)
      } else {
        results.push(item)
      }
    }
  }
  return { ordered: [...pages, ...results], pages, results }
}
