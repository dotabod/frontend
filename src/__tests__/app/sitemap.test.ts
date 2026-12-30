import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { getAllPosts } from '@/lib/blog'

describe('public sitemap', () => {
  it('lists the public pages and published posts without enumerating profiles', () => {
    const xml = readFileSync('public/sitemap.xml', 'utf-8')
    const sitemap = new DOMParser().parseFromString(xml, 'application/xml')
    const urls = Array.from(sitemap.querySelectorAll('url > loc'), (loc) => loc.textContent)
    const routes = [
      '/',
      '/blog',
      '/contact',
      '/cookies',
      '/gift',
      '/privacy-policy',
      '/streamers',
      '/terms-of-service',
      '/whats-new',
      ...getAllPosts().map(({ slug }) => `/blog/${encodeURIComponent(slug)}`),
    ]
    expect(urls.toSorted()).toStrictEqual(
      routes.map((route) => `https://dotabod.com${route}`).toSorted(),
    )
  })
})
