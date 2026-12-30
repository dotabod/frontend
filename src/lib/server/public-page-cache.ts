import type { ExecutionContextLike } from 'vinext/shims/request-context'

type PageCache = Pick<Cache, 'match' | 'put'>

const bypassHeaders = [
  'cookie',
  'authorization',
  'range',
  'x-nextjs-data',
  'x-middleware-prefetch',
  'upgrade',
  'pragma',
  'if-none-match',
  'if-modified-since',
]
const cacheControl = 'cache-control'
// vinext lists these in every App Router response's Vary. A request with one wants something other
// than the page's plain HTML.
const isRouterHeader = (name: string) => /^(?:rsc$|next-|x-vinext-)/iu.test(name)
const bypassesCache = (headers: Headers) =>
  bypassHeaders.some((name) => headers.has(name)) ||
  [...headers.keys()].some(isRouterHeader) ||
  /no-cache|no-store|max-age=0/iu.test(headers.get(cacheControl) ?? '')
const homePolicy = 'public, max-age=0, s-maxage=3600'
// Cloudflare rewrites Cache-Control on what cache.match() returns: production added max-age=14400,
// so browsers kept pages for four hours. Each entry records what its first visitor was sent, here.
const sentPolicyHeader = 'x-dotabod-sent-cache-control'
const noPolicy = 'none'
// What vinext puts on a static page, before and after its own cache holds it. Neither suits the
// homepage, which must refresh hourly.
const staticPolicies = new Set([
  null,
  'no-store, must-revalidate',
  's-maxage=31536000, stale-while-revalidate',
])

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
    !bypassesCache(headers) &&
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
  const vary = headers.get('vary')?.split(',') ?? []
  if (
    headers.has('set-cookie') ||
    headers.has('location') ||
    !vary.every((name) => isRouterHeader(name.trim()))
  ) {
    return false
  }
  // The homepage is static. Dynamic pages must explicitly opt in to shared caching.
  return (
    (home && staticPolicies.has(headers.get(cacheControl))) ||
    /^public, s-maxage=[1-9]\d*(?:, stale-while-revalidate=\d+)?$/u.test(
      headers.get(cacheControl) ?? '',
    )
  )
}

const withoutPolicy = (response: Response) => {
  const page = new Response(response.body, response)
  page.headers.delete(cacheControl)
  return page
}

// A hit sends what the first response did. An entry that doesn't say what that was is a miss.
const fromCache = (cached: Response) => {
  const policy = cached.headers.get(sentPolicyHeader)
  if (policy === null) {
    return null
  }
  const page = new Response(cached.body, cached)
  page.headers.delete(sentPolicyHeader)
  // Added by the cache. A browser would guess a freshness from it, then revalidate past this cache.
  page.headers.delete('last-modified')
  if (policy === noPolicy) {
    page.headers.delete(cacheControl)
  } else {
    page.headers.set(cacheControl, policy)
  }
  return page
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
    const page = cached && fromCache(cached)
    if (page) {
      return page
    }
  } catch {
    // Cache failures must not take down the site.
    return await render()
  }

  const response = await render()
  const home = url.pathname === '/'
  if (canStorePage(response, home, json)) {
    const sent = home ? withoutPolicy(response) : response
    const copy = sent.clone()
    copy.headers.set(sentPolicyHeader, sent.headers.get(cacheControl) ?? noPolicy)
    if (home) {
      // The cache needs a TTL that browsers must not get.
      copy.headers.set(cacheControl, homePolicy)
    }
    context.waitUntil(storePage(cache, request, copy))
    return sent
  }
  return response
}
