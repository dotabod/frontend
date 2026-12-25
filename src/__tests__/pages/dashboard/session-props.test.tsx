import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import type { Session } from 'next-auth'
import { SessionProvider, useSession } from 'next-auth/react'
import type { AppProps } from 'next/app'
import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime'
import type { NextRouter } from 'next/router'
import { hydrateRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { dashboardEnvironment } from '@/__tests__/components/Dashboard/render-dashboard'
import { createMockRouter, createMockSession } from '@/__tests__/utils/mock-factories'
import { sessionSynced, syncSession } from '@/lib/session-sync'
import App from '@/pages/_app'

const pages = {
  '/dashboard': async () => await import('@/pages/dashboard/index'),
  '/dashboard/admin': async () => await import('@/pages/dashboard/admin/index'),
  '/dashboard/admin/manage-channel': async () =>
    await import('@/pages/dashboard/admin/manage-channel'),
  '/dashboard/admin/test-gift': async () => await import('@/pages/dashboard/admin/test-gift'),
  '/dashboard/billing': async () => await import('@/pages/dashboard/billing'),
  '/dashboard/commands': async () => await import('@/pages/dashboard/commands'),
  '/dashboard/data': async () => await import('@/pages/dashboard/data'),
  '/dashboard/diagnostics': async () => await import('@/pages/dashboard/diagnostics'),
  '/dashboard/features': async () => await import('@/pages/dashboard/features/index'),
  '/dashboard/features/advanced': async () => await import('@/pages/dashboard/features/advanced'),
  '/dashboard/features/chat': async () => await import('@/pages/dashboard/features/chat'),
  '/dashboard/features/overlay': async () => await import('@/pages/dashboard/features/overlay'),
  '/dashboard/help': async () => await import('@/pages/dashboard/help'),
  '/dashboard/managers': async () => await import('@/pages/dashboard/managers'),
  '/dashboard/notable-players': async () => await import('@/pages/dashboard/notable-players/index'),
  '/dashboard/whats-new': async () => await import('@/pages/dashboard/whats-new'),
}

const sessionFor = (name: string): Session => {
  const { data } = createMockSession()
  return { ...data, user: { ...data.user, name, role: 'admin' } }
}

const requests: string[] = []
const stubFetch = (session: () => Response | Promise<Response>) => {
  vi.stubGlobal('fetch', async (input: string) => {
    requests.push(input)
    if (input === '/api/auth/csrf') {
      // Stop the sign-out here. The rest of it would leave the page.
      return await Promise.withResolvers<Response>().promise
    }
    return input === '/api/auth/session' ? await session() : new Response(null, { status: 404 })
  })
}

const appFor = (router: NextRouter, Component: AppProps['Component'], session: Session) => {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SAFETY: App reads only the pathname, which every router has.
  const appRouter = router as AppProps['router']
  return (
    <RouterContext.Provider value={router}>
      <App Component={Component} pageProps={{ session }} router={appRouter} />
    </RouterContext.Provider>
  )
}

const Channel = () => <p>{useSession().data?.user.name}</p>

describe('dashboard session from page props', () => {
  let root: Root | null = null
  const container = document.createElement('div')

  beforeEach(() => {
    dashboardEnvironment()
    requests.length = 0
    localStorage.clear()
    localStorage.setItem('lastSingleRunAPI', String(Date.now()))
    document.body.append(container)
  })

  afterEach(() => {
    act(() => {
      root?.unmount()
    })
    root = null
    container.remove()
    cleanup()
    vi.unstubAllGlobals()
  })

  it.each(Object.entries(pages))(
    'renders %s on the server and hydrates it without warnings',
    async (pathname, load) => {
      stubFetch(() => Response.json(sessionFor('Streamer')))
      const { default: Page } = await load()
      const app = appFor(
        createMockRouter({ asPath: pathname, pathname, route: pathname }),
        Page,
        sessionFor('Streamer'),
      )

      vi.stubGlobal('window', undefined)
      vi.stubGlobal('document', undefined)
      let html = ''
      try {
        html = renderToString(app)
      } finally {
        vi.unstubAllGlobals()
      }
      stubFetch(() => Response.json(sessionFor('Streamer')))
      expect(html).not.toContain('dashboard-viewport')

      const problems: unknown[] = []
      const logged = vi.spyOn(console, 'error').mockImplementation((...args) => {
        problems.push(args)
      })
      container.innerHTML = html
      await act(async () => {
        root = hydrateRoot(container, app, {
          onRecoverableError: (error) => {
            problems.push(error)
          },
        })
        await Promise.resolve()
      })

      expect(screen.getByTestId('dashboard-viewport')).toBeInTheDocument()
      const hydration = problems.filter((problem) => /hydrat|did not match/iu.test(String(problem)))
      expect(hydration).toStrictEqual([])
      expect(requests.filter((url) => url === '/api/auth/session')).toHaveLength(1)
      logged.mockRestore()
    },
    // The first case also loads the whole dashboard, which takes several seconds on a busy machine.
    30_000,
  )

  it('moves a second tab to the channel this tab switched to', async () => {
    stubFetch(() => Response.json(sessionFor('New channel')))
    render(
      <SessionProvider session={sessionFor('Old channel')} refetchOnWindowFocus={false}>
        <Channel />
      </SessionProvider>,
    )
    expect(screen.getByText('Old channel')).toBeInTheDocument()

    syncSession()
    await sessionSynced()
    // Browsers deliver the write to every tab but the one that made it.
    const newValue = localStorage.getItem('nextauth.message')
    expect(newValue).not.toBeNull()
    window.dispatchEvent(new StorageEvent('storage', { key: 'nextauth.message', newValue }))

    await expect(screen.findByText('New channel')).resolves.toBeInTheDocument()
  })

  it('signs out only after the background session request has finished', async () => {
    const reply = Promise.withResolvers<Response>()
    stubFetch(async () => await reply.promise)
    const { default: Page } = await pages['/dashboard/data']()
    const session = sessionFor('Streamer')
    // Granted scopes without the followers one send the streamer to sign in again.
    session.user.scope = 'openid chat:read chat:edit'
    const pathname = '/dashboard/data'
    render(appFor(createMockRouter({ asPath: pathname, pathname }), Page, session))
    await act(async () => {
      await Promise.resolve()
    })
    expect(requests).toContain('/api/auth/session')
    expect(requests).not.toContain('/api/auth/csrf')

    reply.resolve(Response.json(session))
    await waitFor(() => {
      expect(requests).toContain('/api/auth/csrf')
    })
  })
})
