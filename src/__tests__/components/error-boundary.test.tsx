import { fireEvent, render, screen } from '@testing-library/react'
import { notFound, redirect } from 'next/navigation'
import { Component } from 'react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import ErrorBoundary from '@/components/error-boundary'

// Stands in for the boundaries Next puts around every page.
interface NextState {
  digest: string | null
}
class NextBoundary extends Component<{ children: ReactNode }, NextState> {
  constructor(props: { children: ReactNode }) {
    super(props)
    this.state = { digest: null }
  }

  static getDerivedStateFromError(error: { digest?: string }): NextState {
    return { digest: error.digest ?? 'none' }
  }

  // oxlint-disable-next-line typescript/promise-function-async -- React calls render itself and needs the children as they are.
  override render() {
    return this.state.digest ?? this.props.children
  }
}

const Throws = ({ run }: { run: () => void }) => {
  // oxlint-disable-next-line react-doctor/no-prop-callback-in-render -- Failing during render is the point.
  run()
  return <p>Loaded</p>
}

describe(ErrorBoundary, () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('shows a fallback, reports the error and can try again', () => {
    const onError = vi.fn<(error: Error) => void>()
    const run = vi.fn<() => void>(() => {
      throw new Error('broken')
    })
    render(
      <ErrorBoundary onError={onError}>
        <Throws run={run} />
      </ErrorBoundary>,
    )
    expect(screen.getByText('Something went wrong')).toBeInTheDocument()
    expect(onError.mock.calls[0]?.[0]).toMatchObject({ message: 'broken' })

    run.mockImplementation(() => {})
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(screen.getByText('Loaded')).toBeInTheDocument()
  })

  it.each([
    ['notFound()', () => notFound(), /404/u],
    ['redirect()', () => redirect('/login'), /NEXT_REDIRECT/u],
    [
      'an error the server reported',
      () => {
        throw Object.assign(new Error('server'), { digest: 'server-123' })
      },
      /server-123/u,
    ],
  ])('leaves %s to Next', (_name, run, digest) => {
    const onError = vi.fn<(error: Error) => void>()
    render(
      <NextBoundary>
        <ErrorBoundary onError={onError}>
          <Throws run={run} />
        </ErrorBoundary>
      </NextBoundary>,
    )
    expect(screen.getByText(digest)).toBeInTheDocument()
    expect(screen.queryByText('Something went wrong')).toBeNull()
    expect(onError).not.toHaveBeenCalled()
  })
})
