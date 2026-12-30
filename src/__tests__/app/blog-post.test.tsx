import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import Page from '@/app/(site)/(default)/blog/[slug]/page'

const render = async (slug: string) => {
  const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ slug }) }))
  return new DOMParser().parseFromString(html, 'text/html')
}

describe('blog post page', () => {
  it('renders the whole post on the server, with linkable headings', async () => {
    // A date with no time is midnight UTC, the day before in the Americas.
    vi.stubEnv('TZ', 'America/Los_Angeles')
    const post = await render('when-innovation-goes-wrong')

    expect(post.querySelector('h1')?.textContent).toBe('When Innovation Goes Wrong')
    expect(post.querySelector('article')?.textContent).toContain('October 14, 2024')
    expect(post.querySelector('article')?.textContent).toContain('By Dotabod Team')
    expect(post.querySelector('h2#why-we-didnt-have-backups')).not.toBeNull()
  })

  it('links back to the blog with one control', async () => {
    const post = await render('paypal-payments')

    expect(post.querySelector('a[href="/blog"]')?.textContent).toBe('Back to blog')
    expect(post.querySelector('button')).toBeNull()
  })
})
