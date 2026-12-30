import { getCurrentScope } from '@sentry/nextjs'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import ErrorPage from '@/app/error'

const capture = vi.spyOn(getCurrentScope(), 'captureException')

describe(ErrorPage, () => {
  beforeEach(() => {
    capture.mockReturnValue('event')
  })

  it('reports an error from the browser once', () => {
    const failure = new Error('render failed')
    const { rerender } = render(<ErrorPage error={failure} />)
    rerender(<ErrorPage error={failure} />)
    expect(screen.getByText('500')).toBeInTheDocument()
    expect(capture).toHaveBeenCalledOnce()
    expect(capture.mock.calls[0][0]).toBe(failure)
  })

  it('leaves a server error to onRequestError', () => {
    render(<ErrorPage error={Object.assign(new Error('hidden'), { digest: '123' })} />)
    expect(screen.getByText('500')).toBeInTheDocument()
    expect(capture).not.toHaveBeenCalled()
  })
})
