import { getCurrentScope } from '@sentry/nextjs'
import { fireEvent, render, screen } from '@testing-library/react'
import { Component } from 'react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createMockRouter, Navigation } from '@/__tests__/utils/navigation'
import DashboardError from '@/app/(dashboard)/error'
import MarketingError from '@/app/(site)/(default)/error'
import StreamerError from '@/app/(site)/(streamer)/error'
import type { PageErrorProps } from '@/components/page-error'

const capture = vi.spyOn(getCurrentScope(), 'captureException')

interface BoundaryState {
  error: Error | null
}

// Stands in for the boundary Next puts around a segment, with the server data as a prop.
class SegmentBoundary extends Component<
  { children: ReactNode; fallback: (props: PageErrorProps) => ReactNode },
  BoundaryState
> {
  constructor(props: SegmentBoundary['props']) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error }
  }

  // oxlint-disable-next-line typescript/promise-function-async -- React calls render itself and needs the children as they are.
  override render() {
    const { error } = this.state
    if (error === null) {
      return this.props.children
    }
    const Fallback = this.props.fallback
    return (
      <Fallback
        error={error}
        reset={() => {
          // oxlint-disable-next-line react/no-set-state -- Only a class can be an error boundary.
          this.setState({ error: null })
        }}
      />
    )
  }
}

describe.each([
  ['dashboard', DashboardError],
  ['marketing', MarketingError],
  ['streamer', StreamerError],
])('%s error page', (_name, ErrorFile) => {
  beforeEach(() => {
    capture.mockReturnValue('event')
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('asks the server again and shows the page once it works', () => {
    let serverWorks = false
    const Page = () => {
      if (!serverWorks) {
        throw Object.assign(new Error('database down'), { digest: 'server-1' })
      }
      return <p>Loaded</p>
    }
    const refresh = vi.fn<() => void>(() => {
      serverWorks = true
    })

    render(
      <Navigation router={createMockRouter({ refresh })}>
        <SegmentBoundary fallback={ErrorFile}>
          <Page />
        </SegmentBoundary>
      </Navigation>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(refresh).toHaveBeenCalledOnce()
    expect(screen.getByText('Loaded')).toBeInTheDocument()
  })

  // vinext passes only the error when the server rendered the error page.
  it('can retry an error the server rendered', () => {
    const refresh = vi.fn<() => void>()

    render(
      <Navigation router={createMockRouter({ refresh })}>
        <ErrorFile error={Object.assign(new Error('hidden'), { digest: 'server-1' })} />
      </Navigation>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(refresh).toHaveBeenCalledOnce()
    expect(capture).not.toHaveBeenCalled()
  })

  it('reports an error from the browser once', () => {
    const failure = new Error('render failed')
    const view = (
      <Navigation>
        <ErrorFile error={failure} />
      </Navigation>
    )
    const { rerender } = render(view)
    rerender(view)

    expect(screen.getByText('Something went wrong')).toBeInTheDocument()
    expect(capture).toHaveBeenCalledOnce()
    expect(capture.mock.calls[0][0]).toBe(failure)
  })
})
