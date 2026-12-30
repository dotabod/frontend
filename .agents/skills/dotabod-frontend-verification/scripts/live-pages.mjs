import { readFile, writeFile } from 'node:fs/promises'

// Usage: node live-pages.mjs save <file> | compare <file>
// Run `save` before a merge and `compare` after its deploy. It sends anonymous GET requests to the
// public site and nothing else. `compare` exits 1 when a status, redirect, title or canonical
// changed, and lists caching separately because a cached copy can be from before the deploy.
const [mode, file] = process.argv.slice(2)
const origin = 'https://dotabod.com'
const userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0 Safari/537.36'
const fixedPaths = [
  '/',
  '/api/auth/providers',
  '/api/auth/session',
  '/api/featured-users',
  '/api/settings',
  '/blog',
  '/dashboard',
  '/dashboard/features',
  '/login',
  '/overlay/not-a-real-id',
  '/privacy-policy',
  '/robots.txt',
  '/sitemap.xml',
  '/streamers',
  '/this-user-does-not-exist-zz9',
  '/verify',
]

const load = async (path) => {
  const response = await fetch(origin + path, {
    headers: { 'user-agent': userAgent },
    redirect: 'manual',
    signal: AbortSignal.timeout(30_000),
  })
  return { body: await response.text(), headers: response.headers, status: response.status }
}

const inspect = async (path) => {
  const { body, headers, status } = await load(path)
  const [head] = body.split('</head>')
  return {
    cache: `${headers.get('cache-control')} ${headers.get('cf-cache-status') ?? ''}`.trim(),
    page: {
      canonicalInHead: head.includes('rel="canonical"'),
      location: headers.get('location'),
      status,
      title: /<title[^>]*>(?<title>[^<]*)/u.exec(head)?.groups?.title ?? null,
    },
  }
}

const inspectAll = async (paths) => {
  const entries = await Promise.all(paths.map(async (path) => [path, await inspect(path)]))
  return Object.fromEntries(entries)
}

if (file === undefined || !['compare', 'save'].includes(mode)) {
  throw new Error('Usage: node live-pages.mjs save <file> | compare <file>')
}

if (mode === 'save') {
  // Profiles come and go, so remember which one was used.
  const { body } = await load('/api/featured-users')
  const profile = JSON.parse(body).topLive[0]?.name
  const paths = profile === undefined ? fixedPaths : [...fixedPaths, `/${profile}`]
  await writeFile(file, JSON.stringify(await inspectAll(paths), null, 2))
  console.log(`Saved ${paths.length} pages`)
} else {
  const before = JSON.parse(await readFile(file, 'utf-8'))
  const after = await inspectAll(Object.keys(before))
  let changes = 0
  for (const [path, { cache, page }] of Object.entries(after)) {
    const old = before[path]
    if (JSON.stringify(old.page) !== JSON.stringify(page)) {
      changes += 1
      console.log(`CHANGED ${path}\n  was ${JSON.stringify(old.page)}\n  now ${JSON.stringify(page)}`)
    }
    if (old.cache !== cache) {
      console.log(`caching ${path}: ${old.cache} -> ${cache}`)
    }
  }
  console.log(changes === 0 ? 'No page changed' : `${changes} pages changed`)
  process.exitCode = changes === 0 ? 0 : 1
}
