// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { sharePage, withPagePolicy } from '../page-policy'

const policy = 'public, s-maxage=60, stale-while-revalidate=300'
const page = (status = 200, headers: Record<string, string> = {}) =>
  new Response('page', {
    headers: { 'Cache-Control': 'private, no-store', 'Content-Type': 'text/html', ...headers },
    status,
  })
const respond = async (response: Response, share = true) =>
  await withPagePolicy(async () => {
    await Promise.resolve()
    if (share) {
      sharePage(policy)
    }
    return response
  })

describe(withPagePolicy, () => {
  it.each([200, 404])('puts the policy the page chose on a %d response', async (status) => {
    const response = await respond(page(status))
    expect(response.status).toBe(status)
    expect(response.headers.get('cache-control')).toBe(policy)
    await expect(response.text()).resolves.toBe('page')
  })

  it.each([
    ['a page that chose none', page(), false],
    ['a failure', page(500), true],
    ['a redirect', page(307, { Location: '/login' }), true],
    ["the router's own request", page(200, { 'Content-Type': 'text/x-component' }), true],
  ])('leaves %s private', async (_name, original, share) => {
    const response = await respond(original, share)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
  })

  it('keeps requests that overlap apart', async () => {
    const [shared, own] = await Promise.all([respond(page()), respond(page(), false)])
    expect(shared.headers.get('cache-control')).toBe(policy)
    expect(own.headers.get('cache-control')).toBe('private, no-store')
  })
})
