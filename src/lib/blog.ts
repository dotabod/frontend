import matter from 'gray-matter'
import { z } from 'zod'

import blogPostSources from '@/generated/blog-posts.json'

export interface Post {
  slug: string
  title: string
  description: string
  date: string
  author: string | null
  draft: boolean
}

export interface BlogArticle {
  meta: Omit<Post, 'draft'> & { image: string | null }
  source: string
}

const frontmatter = z.object({
  author: z.string().nullish(),
  date: z.union([z.date(), z.string(), z.number()]).nullish(),
  description: z.string().nullish(),
  draft: z.coerce.boolean().default(false),
  image: z.string().nullish(),
  title: z.string().nullish(),
})

// The generated sources are immutable for the lifetime of a build.
const published = new Map<string, BlogArticle>()
const posts: Post[] = []
for (const { slug, source } of blogPostSources) {
  const { content, data } = matter(source)
  const fields = frontmatter.parse(data)
  if (fields.draft) {
    continue
  }

  const date = fields.date ?? new Date()
  const meta = {
    author: fields.author ?? null,
    date: date instanceof Date ? date.toISOString() : String(date),
    description: fields.description ?? '',
    slug,
    title: fields.title ?? 'Untitled',
  }
  published.set(slug, { meta: { ...meta, image: fields.image ?? null }, source: content })
  posts.push({ ...meta, draft: false })
}

const byDate = posts.toSorted((a, b) => Date.parse(b.date) - Date.parse(a.date))

export const getAllPosts = (): Post[] => byDate.map((post) => ({ ...post }))

export const getPostSource = (slug: string): string | null =>
  blogPostSources.find((post) => post.slug === slug)?.source ?? null

export const getPublishedPost = (slug: string): BlogArticle | null => published.get(slug) ?? null

export const getLatestPost = (): Post | null => byDate[0] ?? null
