import { describe, expect, it } from 'vitest'

import { selectLatestPost } from '../lib/latest-post.mjs'

const post = (slug, date, extra = '') => ({
  slug,
  source: `---\ntitle: ${slug} title\ndate: ${date}\n${extra}---\n\nBody`,
})

describe(selectLatestPost, () => {
  it('returns only the slug, title and date of the newest post', () => {
    expect(
      selectLatestPost([
        post('older', '2026-01-01'),
        post('newest', '2026-03-01'),
        post('middle', '2026-02-01'),
      ]),
    ).toStrictEqual({
      date: '2026-03-01T00:00:00.000Z',
      slug: 'newest',
      title: 'newest title',
    })
  })

  it('skips a newer draft', () => {
    expect(
      selectLatestPost([
        post('published', '2026-01-01'),
        post('draft', '2026-03-01', 'draft: true\n'),
      ])?.slug,
    ).toBe('published')
  })

  it('keeps filename order when dates are equal', () => {
    expect(selectLatestPost([post('a', '2026-01-01'), post('b', '2026-01-01')])?.slug).toBe('a')
  })

  it('returns null when nothing is published', () => {
    expect(selectLatestPost([post('draft', '2026-03-01', 'draft: true\n')])).toBeNull()
  })
})
