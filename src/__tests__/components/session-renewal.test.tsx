import { act, render, screen } from '@testing-library/react'
import type { Session } from 'next-auth'
import { useSession } from 'next-auth/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createMockSession } from '@/__tests__/utils/mock-factories'
import { Navigation } from '@/__tests__/utils/navigation'
import { AppProviders } from '@/components/app-providers'
import { signOutAfterSync } from '@/lib/session-sync'

const HOUR = 60 * 60 * 1000

const Status = () => <p>{useSession().status}</p>

const wait = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

describe('session renewal while a tab stays open', () => {
  const requests: string[] = []
  let reply: () => Response | Promise<Response>

  const sessionRequests = () => requests.filter((url) => url === '/api/auth/session').length

  const open = async (session: Session | null) => {
    reply = () => Response.json(session ?? {})
    const view = render(
      <Navigation pathname='/dashboard'>
        <AppProviders session={session}>
          <Status />
        </AppProviders>
      </Navigation>,
    )
    await wait(0)
    requests.length = 0
    localStorage.clear()
    return view
  }

  beforeEach(() => {
    vi.useFakeTimers()
    requests.length = 0
    vi.stubGlobal('fetch', async (input: string) => {
      requests.push(input)
      if (input === '/api/auth/csrf') {
        // Stop the sign-out here. The rest of it would leave the page.
        return await Promise.withResolvers<Response>().promise
      }
      return input === '/api/auth/session' ? await reply() : new Response(null, { status: 404 })
    })
    // next-auth reports failed requests to the console and its log endpoint.
    vi.spyOn(console, 'error').mockReturnValue()
    vi.spyOn(navigator, 'sendBeacon').mockReturnValue(true)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('renews every hour without telling other tabs to refetch', async () => {
    await open(createMockSession().data)

    await wait(HOUR - 1)
    expect(sessionRequests()).toBe(0)
    await wait(1)
    expect(sessionRequests()).toBe(1)
    await wait(HOUR)
    expect(sessionRequests()).toBe(2)
    expect(localStorage.getItem('nextauth.message')).toBeNull()
  })

  it('leaves the user signed in when a renewal fails', async () => {
    await open(createMockSession().data)
    reply = () => Response.json({ message: 'failed' }, { status: 500 })

    await wait(HOUR)
    expect(sessionRequests()).toBe(1)
    expect(screen.getByText('authenticated')).toBeInTheDocument()
  })

  it('does not renew for a visitor who is signed out', async () => {
    await open(null)
    expect(screen.getByText('unauthenticated')).toBeInTheDocument()

    await wait(3 * HOUR)
    expect(sessionRequests()).toBe(0)
  })

  it('stops when the page is closed', async () => {
    const { unmount } = await open(createMockSession().data)
    unmount()

    await wait(3 * HOUR)
    expect(sessionRequests()).toBe(0)
  })

  it('makes a sign-out wait for a renewal, which could restore the cookie', async () => {
    await open(createMockSession().data)
    const response = Promise.withResolvers<Response>()
    reply = async () => await response.promise
    await wait(HOUR)

    void signOutAfterSync()
    await wait(1000)
    expect(requests).not.toContain('/api/auth/csrf')

    response.resolve(Response.json(createMockSession().data))
    await wait(0)
    expect(requests).toContain('/api/auth/csrf')
  })
})
