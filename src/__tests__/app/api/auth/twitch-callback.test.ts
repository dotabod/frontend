import { getCurrentScope } from '@sentry/nextjs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SIGN_IN_EXPIRED_REDIRECT } from '@/lib/oauth-callback-guard'

import { apiRequest, routeContext } from '../api-fixtures'

// Auth providers validate their configuration when the route module is loaded.
vi.stubEnv('NEXTAUTH_SECRET', 'callback-fixture')
vi.stubEnv('TWITCH_CLIENT_ID', 'mock-client-id')
vi.stubEnv('TWITCH_CLIENT_SECRET', 'mock-client-secret')
const { GET } = await import('@/app/api/auth/[...nextauth]/route')

const open = async (query: Record<string, string>) =>
  await GET(
    apiRequest(`/api/auth/callback/twitch?${new URLSearchParams(query).toString()}`),
    routeContext({ nextauth: ['callback', 'twitch'] }),
  )

describe('Twitch sign-in callback', () => {
  const captureException = vi.spyOn(getCurrentScope(), 'captureException')
  const captureMessage = vi.spyOn(getCurrentScope(), 'captureMessage')

  beforeEach(() => {
    captureException.mockReturnValue('event')
    captureMessage.mockReturnValue('event')
  })

  it('redirects a bare callback without reporting it', async () => {
    const res = await open({})

    expect(res.status).toBe(302)
    expect(res.headers.get('Location')).toBe(SIGN_IN_EXPIRED_REDIRECT)
    expect(captureException).not.toHaveBeenCalled()
    expect(captureMessage).not.toHaveBeenCalled()
  })

  it('still notes a code that arrives without the state cookie', async () => {
    const res = await open({ code: 'abc', state: 'xyz' })

    expect(res.headers.get('Location')).toBe(SIGN_IN_EXPIRED_REDIRECT)
    expect(captureMessage).toHaveBeenCalledOnce()
  })
})
