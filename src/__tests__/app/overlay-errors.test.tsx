import { getCurrentScope } from '@sentry/nextjs'
import { cleanup, render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Navigation } from '@/__tests__/utils/navigation'

// The boundary reports through a clone of the scope, so watch every scope.
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SAFETY: a scope's prototype declares the scope's methods.
const scopePrototype = Object.getPrototypeOf(getCurrentScope()) as ReturnType<
  typeof getCurrentScope
>

const overlayPaths = ['/overlay/made-up-id', '/overlay/made-up-id/widget']

// A fresh copy of the modules is what a reload gives the page.
const loadPage = async () => {
  vi.resetModules()
  const [boundary, overlay, widget, root] = await Promise.all([
    import('@/components/error-boundary'),
    import('@/app/(overlay)/error'),
    import('@/app/(widget)/error'),
    import('@/app/error'),
  ])
  return {
    ErrorBoundary: boundary.default,
    OverlayError: overlay.default,
    RootError: root.default,
    WidgetError: widget.default,
  }
}

const failRender = () => {
  throw new Error('render failed')
}

const Throws = ({ run }: { run: () => void }) => {
  // oxlint-disable-next-line react-doctor/no-prop-callback-in-render -- Failing during render is the point.
  run()
  return <p>Loaded</p>
}

const open = (children: ReactNode, pathname = '/overlay/made-up-id') =>
  render(<Navigation pathname={pathname}>{children}</Navigation>)

describe('a crashed OBS overlay', () => {
  const reload = vi.fn<() => void>()
  let capture = vi.spyOn(scopePrototype, 'captureException')

  beforeEach(() => {
    vi.useFakeTimers()
    sessionStorage.clear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(window.location, 'reload').mockImplementation(reload)
    capture = vi.spyOn(scopePrototype, 'captureException').mockReturnValue('event')
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it.each(overlayPaths)('shows nothing at %s, reports it and reloads', async (pathname) => {
    const { ErrorBoundary } = await loadPage()

    const view = open(
      <ErrorBoundary>
        <Throws run={failRender} />
      </ErrorBoundary>,
      pathname,
    )

    expect(view.container).toBeEmptyDOMElement()
    expect(capture).toHaveBeenCalledOnce()
    expect(reload).toHaveBeenCalledOnce()
  })

  it.each(['/dashboard', '/overlay', '/overlayfan'])(
    'still shows the error card at %s',
    async (pathname) => {
      const { ErrorBoundary } = await loadPage()

      const view = open(
        <ErrorBoundary>
          <Throws run={failRender} />
        </ErrorBoundary>,
        pathname,
      )

      expect(view.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
      expect(reload).not.toHaveBeenCalled()
    },
  )

  it('waits longer each time it crashes again, up to five minutes', async () => {
    const delays: number[] = []
    // Each pass is one load of the page: crash, wait for the reload, start again.
    const load = async () => {
      reload.mockClear()
      const { ErrorBoundary } = await loadPage()
      const crashedAt = Date.now()
      const view = open(
        <ErrorBoundary>
          <Throws run={failRender} />
        </ErrorBoundary>,
      )
      if (reload.mock.calls.length === 0) {
        await vi.advanceTimersToNextTimerAsync()
      }
      delays.push(Date.now() - crashedAt)
      view.unmount()
      return reload.mock.calls.length
    }

    const loadTimes = async (times: number): Promise<number[]> =>
      times === 0 ? [] : [await load(), ...(await loadTimes(times - 1))]

    const reloads = await loadTimes(9)

    expect(reloads).toStrictEqual(Array.from({ length: 9 }, () => 1))
    expect(delays).toStrictEqual([
      0, 5000, 10_000, 20_000, 40_000, 80_000, 160_000, 300_000, 300_000,
    ])
  })

  it('stays blank without reloading when session storage is unavailable', async () => {
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new DOMException('Denied', 'SecurityError')
    })
    const { ErrorBoundary } = await loadPage()

    const view = open(
      <ErrorBoundary>
        <Throws run={failRender} />
      </ErrorBoundary>,
    )
    await vi.runAllTimersAsync()

    expect(view.container).toBeEmptyDOMElement()
    expect(reload).not.toHaveBeenCalled()
  })

  it.each(['OverlayError', 'WidgetError', 'RootError'] as const)(
    '%s leaves a server error to onRequestError and reloads quietly',
    async (name) => {
      const page = await loadPage()
      const Fallback = page[name]

      const view = open(<Fallback error={Object.assign(new Error('hidden'), { digest: '1' })} />)

      expect(view.container).toBeEmptyDOMElement()
      expect(capture).not.toHaveBeenCalled()
      expect(reload).toHaveBeenCalledOnce()
    },
  )

  it.each(['OverlayError', 'WidgetError', 'RootError'] as const)(
    '%s reports a browser error',
    async (name) => {
      const page = await loadPage()
      const Fallback = page[name]
      const failure = new Error('render failed')

      open(<Fallback error={failure} />)

      expect(capture).toHaveBeenCalledOnce()
      expect(capture.mock.calls[0][0]).toBe(failure)
      // The first reload is immediate, so the report has to be on its way before it.
      expect(capture.mock.invocationCallOrder[0]).toBeLessThan(reload.mock.invocationCallOrder[0])
    },
  )
})
