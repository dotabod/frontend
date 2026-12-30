import { afterEach, describe, expect, it } from 'vitest'

import { replaceQuery } from '@/lib/replace-query'

describe(replaceQuery, () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it('sets and removes parameters, keeping the rest of the URL and the history length', () => {
    window.history.replaceState(null, '', '/dashboard?step=2&plan=PRO#top')
    const entries = window.history.length
    replaceQuery({ gsiType: 'manual', missing: null, plan: null, step: '3' })
    const { hash, pathname, search } = window.location
    expect(pathname + search + hash).toBe('/dashboard?step=3&gsiType=manual#top')
    expect(window.history).toHaveLength(entries)
  })

  it('combines changes made before React renders again', () => {
    window.history.replaceState(null, '', '/dashboard')
    replaceQuery({ modType: 'auto' })
    replaceQuery({ sevenTvType: 'manual' })
    expect(window.location.search).toBe('?modType=auto&sevenTvType=manual')
  })
})
