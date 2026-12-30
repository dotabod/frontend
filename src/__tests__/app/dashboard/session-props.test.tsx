import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import type { Session } from 'next-auth'
import { SessionProvider, useSession } from 'next-auth/react'
import type { ComponentType } from 'react'
import { hydrateRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { dashboardEnvironment } from '@/__tests__/components/Dashboard/render-dashboard'
import { createMockSession } from '@/__tests__/utils/mock-factories'
import { Navigation } from '@/__tests__/utils/navigation'
import { AppProviders } from '@/components/app-providers'
import DashboardShell, { DashboardContent } from '@/components/Dashboard/dashboard-shell'
import { sessionSynced, syncSession } from '@/lib/session-sync'

const pages = {
  '/dashboard': async () => await import('@/app/(dashboard)/dashboard/setup-page'),
  '/dashboard/admin': async () => await import('@/app/(dashboard)/dashboard/admin/admin-page'),
  '/dashboard/admin/manage-channel': async () =>
    await import('@/app/(dashboard)/dashboard/admin/manage-channel/manage-channel-page'),
  '/dashboard/admin/test-gift': async () =>
    await import('@/app/(dashboard)/dashboard/admin/test-gift/test-gift-page'),
  '/dashboard/billing': async () =>
    await import('@/app/(dashboard)/dashboard/billing/billing-page'),
  '/dashboard/commands': async () =>
    await import('@/app/(dashboard)/dashboard/commands/commands-page'),
  '/dashboard/data': async () => await import('@/app/(dashboard)/dashboard/data/data-page'),
  '/dashboard/diagnostics': async () =>
    await import('@/app/(dashboard)/dashboard/diagnostics/diagnostics-page'),
  '/dashboard/features': async () =>
    await import('@/app/(dashboard)/dashboard/features/features-page'),
  '/dashboard/features/advanced': async () =>
    await import('@/app/(dashboard)/dashboard/features/advanced/advanced-page'),
  '/dashboard/features/chat': async () =>
    await import('@/app/(dashboard)/dashboard/features/chat/chat-page'),
  '/dashboard/features/overlay': async () =>
    await import('@/app/(dashboard)/dashboard/features/overlay/overlay-features-page'),
  '/dashboard/help': async () => await import('@/app/(dashboard)/dashboard/help/help-page'),
  '/dashboard/managers': async () =>
    await import('@/app/(dashboard)/dashboard/managers/managers-page'),
  '/dashboard/notable-players': async () =>
    await import('@/app/(dashboard)/dashboard/notable-players/notable-players-page'),
  '/dashboard/whats-new': async () =>
    await import('@/app/(dashboard)/dashboard/whats-new/whats-new-page'),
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

// What the dashboard layout and a page.tsx render together.
const appFor = (pathname: string, Page: ComponentType, session: Session) => (
  <Navigation pathname={pathname}>
    <AppProviders session={session}>
      <DashboardShell>
        <DashboardContent>
          <Page />
        </DashboardContent>
      </DashboardShell>
    </AppProviders>
  </Navigation>
)

const Channel = () => <p>{useSession().data?.user.name}</p>

// Each group of pages has its own layout, so a link between groups remounts the providers.
const layout = (name: string, session?: Session) => (
  <Navigation>
    <AppProviders key={name} session={session}>
      <Channel />
    </AppProviders>
  </Navigation>
)

describe('dashboard session from the layout', () => {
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
      const app = appFor(pathname, Page, sessionFor('Streamer'))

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

  it.each([sessionFor('Streamer'), null])(
    'renders the page on the server, where its redirect or 404 has to run (%#)',
    (session) => {
      const html = renderToString(
        <Navigation>
          <AppProviders session={session}>
            <DashboardShell>
              <p>Page ran</p>
            </DashboardShell>
          </AppProviders>
        </Navigation>,
      )
      expect(html).toContain('Page ran')
      // next-auth keeps the session in a module variable until a mounted provider goes away.
      render(<SessionProvider session={null}>{null}</SessionProvider>)
    },
  )

  it('requests the session once after a link from a public page, which has its own providers', async () => {
    stubFetch(() => Response.json(sessionFor('Streamer')))
    const { rerender } = render(layout('site'))
    await expect(screen.findByText('Streamer')).resolves.toBeInTheDocument()
    requests.length = 0

    rerender(layout('dashboard', sessionFor('Streamer')))
    expect(screen.getByText('Streamer')).toBeInTheDocument()
    await act(async () => {
      await sessionSynced()
    })
    expect(requests.filter((url) => url === '/api/auth/session')).toHaveLength(1)
  })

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
    render(appFor(pathname, Page, session))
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
