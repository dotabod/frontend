import { act, render, screen, waitFor } from '@testing-library/react'
import type { Session } from 'next-auth'
import { SessionProvider, useSession } from 'next-auth/react'
import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createMockRouter, createMockSession } from '@/__tests__/utils/mock-factories'
import { PageSession } from '@/components/page-session'
import { sessionSynced } from '@/lib/session-sync'

const sessionFor = (name: string): Session => {
  const { data } = createMockSession()
  return { ...data, user: { ...data.user, name } }
}

const Status = () => {
  const { data, status } = useSession()
  return <p>{`${status} ${data?.user.name ?? 'nobody'}`}</p>
}

const failed = () => Response.json({ message: 'failed' }, { status: 500 })

const stubSession = (reply: () => Response | Promise<Response>) => {
  vi.stubGlobal('fetch', async (url: string) =>
    url === '/api/auth/session' ? await reply() : new Response(null),
  )
}

const messageFromAnotherTab = () => {
  const newValue = JSON.stringify({ data: { trigger: 'getSession' }, event: 'session' })
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', { key: 'nextauth.message', newValue }))
  })
}

describe('session sent with a dashboard page', () => {
  const replace = vi.fn<(url: string) => Promise<boolean>>()
  const router = createMockRouter({ asPath: '/dashboard/commands', replace })
  const appFor = (session?: Session) => (
    <RouterContext.Provider value={router}>
      <SessionProvider session={session} refetchOnWindowFocus={false}>
        <PageSession session={session}>
          <Status />
        </PageSession>
      </SessionProvider>
    </RouterContext.Provider>
  )

  beforeEach(() => {
    replace.mockResolvedValue(true)
    vi.spyOn(console, 'error').mockReturnValue()
    // next-auth reports failed requests to its log endpoint.
    vi.spyOn(navigator, 'sendBeacon').mockReturnValue(true)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('is used after a link from a public page while the browser request hangs', () => {
    stubSession(async () => await Promise.withResolvers<Response>().promise)
    const { rerender } = render(appFor())
    expect(screen.getByText('loading nobody')).toBeInTheDocument()

    rerender(appFor(sessionFor('Streamer')))
    expect(screen.getByText('authenticated Streamer')).toBeInTheDocument()

    rerender(appFor())
    expect(screen.getByText('loading nobody')).toBeInTheDocument()
  })

  it('is used after a link from a public page where the browser request failed', async () => {
    stubSession(failed)
    const { rerender } = render(appFor())
    await expect(screen.findByText('unauthenticated nobody')).resolves.toBeInTheDocument()

    rerender(appFor(sessionFor('Streamer')))
    expect(screen.getByText('authenticated Streamer')).toBeInTheDocument()
    expect(replace).not.toHaveBeenCalled()
  })

  it('is checked again by the server before an open tab trusts it after a failure', async () => {
    stubSession(failed)
    const { rerender } = render(appFor(sessionFor('Old channel')))
    messageFromAnotherTab()

    // Nothing shows until the server answers, because the user may have signed out.
    await expect(screen.findByText('unauthenticated nobody')).resolves.toBeInTheDocument()
    await waitFor(() => {
      expect(replace).toHaveBeenCalledExactlyOnceWith('/dashboard/commands', undefined, {
        scroll: false,
      })
    })

    rerender(appFor(sessionFor('New channel')))
    expect(screen.getByText('authenticated New channel')).toBeInTheDocument()

    messageFromAnotherTab()
    expect(screen.getByText('unauthenticated nobody')).toBeInTheDocument()
    expect(replace).toHaveBeenCalledTimes(2)
  })

  it('makes a sign-out wait for the browser request, which could renew the cookie', async () => {
    const reply = Promise.withResolvers<Response>()
    stubSession(async () => await reply.promise)
    const { rerender } = render(appFor())
    rerender(appFor(sessionFor('Streamer')))
    const synced = vi.fn<() => void>()
    void sessionSynced().then(synced)
    await act(async () => {
      await Promise.resolve()
    })
    expect(synced).not.toHaveBeenCalled()

    reply.resolve(Response.json(sessionFor('Streamer')))
    await waitFor(() => {
      expect(synced).toHaveBeenCalledOnce()
    })
  })

  it('gives way to the session the browser loads', async () => {
    stubSession(() => Response.json(sessionFor('New channel')))
    const { rerender } = render(appFor())
    rerender(appFor(sessionFor('Old channel')))
    await expect(screen.findByText('authenticated New channel')).resolves.toBeInTheDocument()
  })
})
