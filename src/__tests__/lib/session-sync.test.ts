import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { signOutAfterSync, syncSession } from '@/lib/session-sync'

describe('actions that change who is signed in', () => {
  const requests: string[] = []
  let reply = Promise.withResolvers<Response>()

  beforeEach(() => {
    vi.useFakeTimers()
    requests.length = 0
    reply = Promise.withResolvers<Response>()
    vi.stubGlobal('fetch', async (input: string) => {
      requests.push(input)
      return input === '/api/auth/session'
        ? await reply.promise
        : await Promise.withResolvers<Response>().promise
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('wait for the background session request, which could renew the old cookie', async () => {
    syncSession()
    void signOutAfterSync({ callbackUrl: '/' })
    await vi.advanceTimersByTimeAsync(1000)
    expect(requests).toStrictEqual(['/api/auth/session'])

    reply.resolve(Response.json({}))
    await vi.advanceTimersByTimeAsync(0)
    expect(requests).toContain('/api/auth/csrf')
  })

  it('go ahead after three seconds when that request stalls', async () => {
    syncSession()
    void signOutAfterSync()
    await vi.advanceTimersByTimeAsync(2999)
    expect(requests).not.toContain('/api/auth/csrf')
    await vi.advanceTimersByTimeAsync(1)
    expect(requests).toContain('/api/auth/csrf')
  })

  it('go ahead at once when that request has finished', async () => {
    reply.resolve(Response.json({}))
    syncSession()
    await vi.advanceTimersByTimeAsync(0)
    void signOutAfterSync()
    await vi.advanceTimersByTimeAsync(0)
    expect(requests).toContain('/api/auth/csrf')
  })
})
