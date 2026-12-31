// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

import { servePublicPage } from '../public-page-cache'

const publicHeaders = {
  'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
  'Content-Type': 'text/html; charset=utf-8',
}
// Every App Router response from vinext carries this.
const routerVary = 'RSC, Next-Router-State-Tree, Next-Url, X-Vinext-Mounted-Slots'
const setup = () => {
  const pending: Promise<unknown>[] = []
  const context = {
    waitUntil: (work: Promise<unknown>) => {
      pending.push(work)
    },
  }
  const match = vi.fn<Cache['match']>()
  const put = vi.fn<Cache['put']>()
  const open = vi
    .fn<() => Promise<Pick<Cache, 'match' | 'put'>>>()
    .mockResolvedValue({ match, put })
  const render = vi
    .fn<() => Promise<Response>>()
    .mockResolvedValue(new Response('fresh', { headers: publicHeaders }))
  const get = async (path: string, init?: RequestInit) => {
    const url = new URL(path, 'https://example.test')
    const response = await servePublicPage(new Request(url, init), url, context, render, open)
    await Promise.all(pending)
    return response
  }
  return { get, match, open, put, render }
}

// What production does to a Cache-Control read back from cache.match():
// `public, max-age=0, s-maxage=3600` comes back as `public, max-age=14400, s-maxage=3600`.
const withBrowserTtl = (policy: string) => {
  const [scope, ...rest] = policy.split(', ').filter((part) => !part.startsWith('max-age='))
  return [scope, 'max-age=14400', ...rest].join(', ')
}

const useZoneCache = ({ match, put }: Pick<ReturnType<typeof setup>, 'match' | 'put'>) => {
  put.mockImplementation(async (_request, stored) => {
    const headers = new Headers(stored.headers)
    headers.set('Cache-Control', withBrowserTtl(headers.get('Cache-Control') ?? 'public'))
    headers.set('Last-Modified', 'Wed, 30 Dec 2026 14:50:37 GMT')
    match.mockResolvedValue(new Response(await stored.arrayBuffer(), { headers }))
  })
}

describe(servePublicPage, () => {
  it('returns cached pages without invoking the renderer', async () => {
    const { get, match, render } = setup()
    match.mockResolvedValue(
      new Response('cached', { headers: { 'x-dotabod-sent-cache-control': 'none' } }),
    )
    const response = await get('/streamers')
    await expect(response.text()).resolves.toBe('cached')
    expect(render).not.toHaveBeenCalled()
  })

  it.each<Record<string, string>>([
    {},
    { 'Cache-Control': 'no-store, must-revalidate' },
    { 'Cache-Control': 's-maxage=31536000, stale-while-revalidate' },
  ])('keeps the static homepage TTL internal on misses and hits for %o', async (policy) => {
    const { get, match, put, render } = setup()
    render.mockResolvedValue(
      new Response('home', { headers: { 'Content-Type': 'text/html', ...policy } }),
    )
    const miss = await get('/')
    const [[, copy]] = put.mock.calls
    expect(copy.headers.get('cache-control')).toContain('s-maxage=3600')
    match.mockResolvedValue(copy)
    const hit = await get('/')
    expect(miss.headers.get('cache-control')).toBeNull()
    expect(hit.headers.get('cache-control')).toBeNull()
    await expect(hit.text()).resolves.toBe('home')
    expect(render).toHaveBeenCalledOnce()
  })

  it.each([
    ['/', 'text/html', 's-maxage=31536000, stale-while-revalidate', null],
    ['/streamers', 'text/html', publicHeaders['Cache-Control'], publicHeaders['Cache-Control']],
    ['/api/featured-users', 'application/json', 'public, s-maxage=15', 'public, s-maxage=15'],
  ])(
    'sends browsers the same policy from the cache as on the first response for %s',
    async (path, type, rendered, sent) => {
      const { get, match, put, render } = setup()
      useZoneCache({ match, put })
      render.mockResolvedValue(
        new Response('page', { headers: { 'Cache-Control': rendered, 'Content-Type': type } }),
      )
      const miss = await get(path)
      const hit = await get(path)
      expect(render).toHaveBeenCalledOnce()
      for (const response of [miss, hit]) {
        expect(response.headers.get('cache-control')).toBe(sent)
        expect(response.headers.get('last-modified')).toBeNull()
        expect(response.headers.get('x-dotabod-sent-cache-control')).toBeNull()
      }
      await expect(hit.text()).resolves.toBe('page')
    },
  )

  it('renders again over an entry that does not record what browsers were sent', async () => {
    const { get, match, put, render } = setup()
    match.mockResolvedValue(
      new Response('old', { headers: { 'Cache-Control': 'public, max-age=14400, s-maxage=3600' } }),
    )
    const response = await get('/streamers')
    await expect(response.text()).resolves.toBe('fresh')
    expect(response.headers.get('cache-control')).toBe(publicHeaders['Cache-Control'])
    expect(render).toHaveBeenCalledOnce()
    expect(put).toHaveBeenCalledOnce()
  })

  it('stores App Router pages, whose Vary names only router headers', async () => {
    const { get, put, render } = setup()
    render.mockResolvedValue(
      new Response('fresh', { headers: { ...publicHeaders, Vary: routerVary } }),
    )
    await get('/fixture')
    expect(put).toHaveBeenCalledOnce()
  })

  it('stores a clone with the page freshness policy and leaves the original readable', async () => {
    const { get, put } = setup()
    const response = await get('/fixture/matches')
    expect(put).toHaveBeenCalledOnce()
    const [[request, copy]] = put.mock.calls
    expect(request).toMatchObject({ url: 'https://example.test/fixture/matches' })
    expect(copy.headers.get('cache-control')).toBe(publicHeaders['Cache-Control'])
    await expect(copy.text()).resolves.toBe('fresh')
    await expect(response.text()).resolves.toBe('fresh')
  })

  it.each([
    '/api/settings?username=fixture',
    '/api/subscription/by-username?username=fixture',
    '/api/featured-users',
  ])('caches only successful, explicitly shared JSON for %s', async (path) => {
    const { get, put, match, render } = setup()
    const headers = { 'Cache-Control': 'public, s-maxage=15' }
    render.mockResolvedValueOnce(Response.json({ fixture: true }, { headers }))
    await get(path, { headers: { Accept: 'application/json' } })
    const [[request, response]] = put.mock.calls
    expect(request).toMatchObject({ url: `https://example.test${path}` })
    match.mockResolvedValueOnce(response)
    const hit = await get(path)
    await expect(hit.json()).resolves.toStrictEqual({ fixture: true })
    expect(render).toHaveBeenCalledOnce()

    render.mockResolvedValueOnce(Response.json({ error: true }, { headers, status: 503 }))
    await get(path)
    render.mockResolvedValueOnce(Response.json({ private: true }))
    await get(path)
    await get(path)
    expect(put).toHaveBeenCalledOnce()
    await get(path, { headers: { Cookie: 'session=fixture' } })
    await get(path, { headers: { Authorization: 'Bearer fixture' } })
    expect(match).toHaveBeenCalledTimes(5)
  })

  it.each([
    '/dashboard',
    '/dashboard/features',
    '/_next/data/version/dashboard.json',
    '/overlay/player0',
    '/api/settings',
    '/api/settings?id=secret',
    '/api/settings?username=fixture&id=secret',
    '/api/settings?username=one&username=two',
    '/api/settings?username=fixture%26id%3Dsecret',
    '/api/subscription/by-username?username=fixture&extra=1',
    '/api/featured-users?extra=1',
    '/fixture/gift?canceled=true',
    '/fixture?from=login',
    '/_next/data/version/fixture.json',
  ])('bypasses %s', async (path) => {
    const { get, open } = setup()
    await get(path)
    expect(open).not.toHaveBeenCalled()
  })

  it.each([
    'Cookie',
    'Authorization',
    'Range',
    'RSC',
    'x-nextjs-data',
    'Next-Router-State-Tree',
    'Next-Url',
    'X-Vinext-Mounted-Slots',
  ])('bypasses requests with %s', async (header) => {
    const { get, open } = setup()
    await get('/fixture', { headers: { [header]: 'test' } })
    expect(open).not.toHaveBeenCalled()
  })

  it('honors reloads, non-HTML requests and non-GET methods', async () => {
    const { get, open } = setup()
    await get('/fixture', { headers: { 'Cache-Control': 'no-cache' } })
    await get('/fixture', { headers: { Accept: 'application/json' } })
    await get('/fixture', { method: 'POST' })
    expect(open).not.toHaveBeenCalled()
  })

  it.each<Record<string, string>>([
    { 'Set-Cookie': 'example' },
    { Vary: 'Origin' },
    { Vary: `${routerVary}, Cookie` },
    { Vary: '*' },
    { 'Cache-Control': 'private, no-store' },
    { 'Content-Type': 'application/json' },
  ])('never stores an unsafe response %o', async (headers) => {
    const { get, put, render } = setup()
    render.mockResolvedValue(new Response('private', { headers: { ...publicHeaders, ...headers } }))
    await get('/fixture')
    expect(put).not.toHaveBeenCalled()
  })

  it('requires a shared policy for dynamic pages and never caches failures', async () => {
    const { get, put, render } = setup()
    render.mockResolvedValueOnce(
      new Response('private', { headers: { 'Content-Type': 'text/html' } }),
    )
    await get('/fixture')
    render.mockResolvedValueOnce(new Response('retry', { headers: publicHeaders, status: 500 }))
    await get('/')
    expect(put).not.toHaveBeenCalled()
  })

  it('never stores a homepage that became private', async () => {
    const { get, put, render } = setup()
    render.mockResolvedValue(
      new Response('home', {
        headers: { 'Cache-Control': 'private, no-store', 'Content-Type': 'text/html' },
      }),
    )
    await get('/')
    expect(put).not.toHaveBeenCalled()
  })

  it('keeps serving the page on cache lookup and write failures', async () => {
    const { get, match, put, render } = setup()
    match.mockRejectedValueOnce(new Error('read'))
    put.mockRejectedValueOnce(new Error('write'))
    const first = await get('/fixture')
    render.mockResolvedValue(new Response('fresh', { headers: publicHeaders }))
    const second = await get('/fixture')
    await expect(first.text()).resolves.toBe('fresh')
    await expect(second.text()).resolves.toBe('fresh')
    expect(render).toHaveBeenCalledTimes(2)
  })
})
