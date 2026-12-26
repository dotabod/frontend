import { getCurrentScope } from '@sentry/nextjs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { reportActionError, reportError } from '@/lib/report-error'
import { withErrorHandling } from '@/lib/stripe/utils/error-handling'

const capture = vi.spyOn(getCurrentScope(), 'captureException')

describe(reportError, () => {
  beforeEach(() => {
    capture.mockReturnValue('event')
    vi.spyOn(console, 'error').mockReturnValue()
    vi.spyOn(console, 'warn').mockReturnValue()
  })

  it('sends the original error with a searchable operation and its context', () => {
    const failure = new Error('database offline')
    reportError('Checkout creation failed', failure, { invoiceId: 'in_1' })

    expect(capture.mock.calls[0][0]).toBe(failure)
    expect(capture.mock.calls[0][1]).toMatchObject({
      captureContext: {
        extra: { invoiceId: 'in_1' },
        tags: { operation: 'Checkout creation failed' },
      },
    })
  })

  it('names the operation when there is no error object', () => {
    reportError('Paid checkout has no price ID', null)

    expect(capture.mock.calls[0][0]).toMatchObject({ message: 'Paid checkout has no price ID' })
  })

  it('groups billing failures by operation and keeps user IDs out of Sentry', async () => {
    const run = withErrorHandling(
      async () => await Promise.reject(new Error('stripe down')),
      'handleRefund(ch_1)',
      'user-secret',
    )

    await expect(run).resolves.toBeNull()
    expect(capture.mock.calls[0][1]).toMatchObject({
      captureContext: { extra: { target: 'ch_1' }, tags: { operation: 'Error in handleRefund' } },
    })
    expect(JSON.stringify(capture.mock.calls[0][1])).not.toContain('user-secret')
  })

  it.each([
    new TypeError('Failed to fetch'),
    new TypeError('Failed to fetch (dotabod.com)'),
    new Error('Network Error'),
    new DOMException('Stopped', 'AbortError'),
  ])('keeps dropped connections out of Sentry: $message', (failure) => {
    reportActionError('Could not start checkout', failure)

    expect(capture).not.toHaveBeenCalled()
  })

  it('reports a failed action that reached the server', () => {
    reportActionError('Could not start checkout', new Error('Failed to create checkout session'))

    expect(capture).toHaveBeenCalledOnce()
  })
})
