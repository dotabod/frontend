import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import matter from 'gray-matter'

import { selectLatestPost } from './lib/latest-post.mjs'

const repositoryRoot = path.resolve(import.meta.dirname, '..')
const postsDirectory = path.join(repositoryRoot, 'src/content/blog')
const outputPath = path.join(repositoryRoot, 'src/generated/blog-posts.json')
const latestPostPath = path.join(repositoryRoot, 'src/generated/latest-post.json')

const directoryEntries = await readdir(postsDirectory)
const filenames = directoryEntries.filter((filename) => filename.endsWith('.md')).toSorted()

const posts = await Promise.all(
  filenames.map(async (filename) => ({
    slug: filename.replace(/\.md$/u, ''),
    source: await readFile(path.join(postsDirectory, filename), 'utf-8'),
  })),
)

await mkdir(path.dirname(outputPath), { recursive: true })
await writeFile(outputPath, `${JSON.stringify(posts, null, 2)}\n`)
// The banner is on most pages, so it gets this small file instead of every post.
await writeFile(latestPostPath, `${JSON.stringify(selectLatestPost(posts), null, 2)}\n`)

// Profiles are discovered through the streamer directory, without enumerating accounts.
const routes = [
  '/',
  '/streamers',
  '/gift',
  '/whats-new',
  '/contact',
  '/privacy-policy',
  '/terms-of-service',
  '/cookies',
  '/blog',
]

for (const { source, slug } of posts) {
  const draft = Boolean(matter(source).data.draft)
  if (!draft) {
    routes.push(`/blog/${encodeURIComponent(slug)}`)
  }
}

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${routes.map((route) => `  <url><loc>https://dotabod.com${route}</loc></url>`).join('\n')}
</urlset>
`
await writeFile(path.join(repositoryRoot, 'public/sitemap.xml'), sitemap)
