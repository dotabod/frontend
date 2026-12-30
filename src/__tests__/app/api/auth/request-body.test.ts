import { describe, expect, it, vi } from 'vitest'

import { apiRequest, routeContext } from '../api-fixtures'

// Auth providers validate their configuration when the route module is loaded.
vi.stubEnv('NEXTAUTH_SECRET', 'body-fixture')
vi.stubEnv('TWITCH_CLIENT_ID', 'mock-client-id')
vi.stubEnv('TWITCH_CLIENT_SECRET', 'mock-client-secret')
const { POST } = await import('@/app/api/auth/[...nextauth]/route')

const signOutRequest = (body: string, contentType: string) =>
  apiRequest('/api/auth/signout', {
    body,
    headers: { 'content-type': contentType },
    method: 'POST',
  })

const context = () => routeContext({ nextauth: ['signout'] })

describe('posted body to the auth routes', () => {
  it('answers 400 to malformed JSON, which NextAuth would throw on', async () => {
    const res = await POST(signOutRequest('{', 'application/json'), context())

    expect(res.status).toBe(400)
    await expect(res.json()).resolves.toStrictEqual({ error: 'Invalid JSON' })
  })

  it('leaves a form post for NextAuth to read', async () => {
    const form = 'csrfToken=abc&json=true'
    const request = signOutRequest(form, 'application/x-www-form-urlencoded')
    const read = vi.spyOn(request, 'text')

    // NextAuth reads the body, then asks next/headers for cookies, which only a server has.
    await expect(POST(request, context())).rejects.toThrow('outside a request scope')

    expect(read).toHaveBeenCalledOnce()
    await expect(read.mock.results[0].value).resolves.toBe(form)
  })
})
