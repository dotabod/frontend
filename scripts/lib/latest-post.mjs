import matter from 'gray-matter'

// Picks the same post as getLatestPost() in src/lib/blog.ts, but skips posts with no date.
/** @param {{ slug: string, source: string }[]} posts - Blog sources in filename order. */
export const selectLatestPost = (posts) => {
  let latest = null
  for (const { slug, source } of posts) {
    const { data } = matter(source)
    if (data.draft || !data.date) {
      continue
    }
    const date = new Date(data.date).toISOString()
    if (latest === null || date > latest.date) {
      latest = { date, slug, title: data.title ?? 'Untitled' }
    }
  }
  return latest
}
