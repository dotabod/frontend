import type { ExecutionContextLike } from 'vinext/shims/request-context'

type PageCache = Pick<Cache, 'match' | 'put'>

const bypassHeaders = [
  'cookie',
  'authorization',
  'range',
  'rsc',
  'x-nextjs-data',
  'x-middleware-prefetch',
  'next-router-state-tree',
  'upgrade',
  'pragma',
  'if-none-match',
  'if-modified-since',
]
const cacheControl = 'cache-control'
const homePolicy = 'public, max-age=0, s-maxage=3600'

// Only the public profile lookups accept a query. Never match an OBS id,
// a duplicate parameter or a request containing both a username and an id.
const isPublicJson = (url: URL) => {
  if (url.pathname === '/api/featured-users') {
    return !url.search
  }
  const profile =
    url.pathname === '/api/settings' || url.pathname === '/api/subscription/by-username'
  return profile && /^\?username=[a-zA-Z0-9_]{1,25}$/u.test(url.search)
}

const isPublicNavigation = (request: Request, url: URL, json: boolean) => {
  if (request.method !== 'GET' || (!json && url.search)) {
    return false
  }
  if (
    !json &&
    ((url.pathname !== '/' && !/^\/[a-z0-9_]{1,25}(?:\/(?:matches|gift))?$/u.test(url.pathname)) ||
      /^\/(?:api|dashboard|overlay|_next)(?:\/|$)/u.test(url.pathname))
  ) {
    return false
  }

  const { headers } = request
  const accept = headers.get('accept') ?? '*/*'
  return (
    !bypassHeaders.some((name) => headers.has(name)) &&
    !/no-cache|no-store|max-age=0/iu.test(headers.get(cacheControl) ?? '') &&
    (accept.includes('*/*') || accept.includes(json ? 'application/json' : 'text/html'))
  )
}

const canStorePage = (response: Response, home: boolean, json: boolean) => {
  const { headers } = response
  if (
    response.status !== 200 ||
    headers.get('content-type')?.split(';')[0] !== (json ? 'application/json' : 'text/html')
  ) {
    return false
  }
  if (headers.has('set-cookie') || headers.has('vary') || headers.has('location')) {
    return false
  }
  // The homepage is static. Dynamic pages must explicitly opt in to shared caching.
  const policy = headers.get(cacheControl)
  return (
    (home && policy === null) ||
    /^public, s-maxage=[1-9]\d*(?:, stale-while-revalidate=\d+)?$/u.test(policy ?? '')
  )
}

const storePage = async (cache: PageCache, request: Request, copy: Response) => {
  try {
    await cache.put(request, copy)
  } catch {
    // The original response is already on its way to the browser.
  }
}

export const servePublicPage = async (
  request: Request,
  url: URL,
  context: ExecutionContextLike,
  render: () => Promise<Response>,
  openCache: () => Promise<PageCache>,
): Promise<Response> => {
  const json = isPublicJson(url)
  if (!isPublicNavigation(request, url, json)) {
    return await render()
  }

  let cache: PageCache
  try {
    cache = await openCache()
    const cached = await cache.match(request)
    if (cached) {
      // Keep the synthetic homepage TTL local to this build's cache namespace.
      if (url.pathname === '/' && cached.headers.get(cacheControl) === homePolicy) {
        const page = new Response(cached.body, cached)
        page.headers.delete(cacheControl)
        return page
      }
      return cached
    }
  } catch {
    // Cache failures must not take down the site.
    return await render()
  }

  const response = await render()
  const home = url.pathname === '/'
  if (canStorePage(response, home, json)) {
    const copy = response.clone()
    if (home && !copy.headers.has(cacheControl)) {
      copy.headers.set(cacheControl, homePolicy)
    }
    context.waitUntil(storePage(cache, request, copy))
  }
  return response
}
