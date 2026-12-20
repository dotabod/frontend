import { act, fireEvent, render, screen } from '@testing-library/react'
import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime'
import type { NextRouter } from 'next/router'
import { StrictMode } from 'react'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'

import { createMockRouter } from '@/__tests__/utils/mock-factories'
import { PaymentStatusAlert } from '@/components/Billing/payment-status-alert'

// SWR binds the focus timer on import, so it needs the same clock as the poller.
vi.hoisted(() => {
  vi.useFakeTimers()
})

const processing = (invoice: string) => ({ crypto: 'true', invoice, payment: 'processing' })

const alertFor = (query: NextRouter['query']) => {
  const router = createMockRouter({ pathname: '/dashboard/billing', query })
  return (
    <RouterContext.Provider value={router}>
      <PaymentStatusAlert />
    </RouterContext.Provider>
  )
}

const payment = (invoiceId: string, type: string) =>
  Response.json({
    amount: 6,
    chargeId: 'charge_test',
    currency: 'usd',
    invoice: { number: null },
    invoiceId,
    statusInfo: {
      canRetry: type === 'expired',
      description: 'Payment details',
      message: `Payment ${type}`,
      type,
    },
  })

const advance = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

describe(PaymentStatusAlert, () => {
  afterEach(() => {
    vi.clearAllTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  afterAll(() => {
    vi.useRealTimers()
  })

  it('explains an incomplete return without checking or recreating a payment', () => {
    const request = vi.fn<typeof fetch>()
    vi.stubGlobal('fetch', request)
    const router = createMockRouter({ pathname: '/dashboard/billing', query: { paid: 'false' } })
    render(
      <RouterContext.Provider value={router}>
        <PaymentStatusAlert />
      </RouterContext.Provider>,
    )
    expect(screen.getByRole('status')).toHaveTextContent('Checkout didn’t finish')
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(router.replace).toHaveBeenCalledWith('/dashboard/billing', undefined, { shallow: true })
    expect(request).not.toHaveBeenCalled()
  })

  it('does not poll for ambiguous invoices or unrelated payment callbacks', async () => {
    const request = vi.fn<typeof fetch>()
    vi.stubGlobal('fetch', request)
    const { rerender } = render(alertFor({ ...processing('in_test'), invoice: ['one', 'two'] }))
    rerender(alertFor({ invoice: 'in_test', payment: 'processing' }))
    await advance(60_000)
    expect(request).not.toHaveBeenCalled()
  })

  it('resumes an overdue poll only when the tab becomes visible', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(payment('in_test', 'processing'))
      .mockResolvedValueOnce(payment('in_test', 'success'))
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    vi.stubGlobal('fetch', request)
    render(alertFor(processing('in_test')))
    await advance()
    hidden.mockReturnValue(true)
    await advance(90_000)
    expect(request).toHaveBeenCalledOnce()
    hidden.mockReturnValue(false)
    fireEvent(document, new Event('visibilitychange'))
    await advance()
    expect(screen.getByText('Payment success')).toBeVisible()
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('retries a transient failure but stops when the invoice is unavailable', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(Response.json({ error: 'Payment not found' }, { status: 404 }))
    vi.stubGlobal('fetch', request)
    render(alertFor(processing('in_test')))
    await advance()
    expect(screen.getByRole('alert')).toHaveTextContent('Check your connection')
    await advance(30_000)
    expect(screen.getByRole('alert')).toHaveTextContent('Payment not found')
    await advance(60_000)
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('makes a single initial request even when React replays mount effects', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(payment('in_test', 'success'))
    vi.stubGlobal('fetch', request)
    render(<StrictMode>{alertFor(processing('in_test'))}</StrictMode>)
    await advance()
    expect(request).toHaveBeenCalledOnce()
    expect(screen.getByText('Payment success')).toBeVisible()
  })

  it('cancels a pending renewal link when the buyer leaves the invoice', async () => {
    const pending = Promise.withResolvers<Response>()
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(payment('in_test', 'expired'))
      .mockReturnValueOnce(pending.promise)
    vi.stubGlobal('fetch', request)
    const { rerender } = render(alertFor(processing('in_test')))
    await advance()
    const button = screen.getByRole('button', { name: 'Get a new payment link' })
    fireEvent.click(button)
    fireEvent.click(button)
    expect(request).toHaveBeenCalledTimes(2)
    expect(request.mock.calls[1]?.[0]).toBe('/api/stripe/crypto-invoice')
    rerender(alertFor({}))
    expect(request.mock.calls[1]?.[1]?.signal?.aborted).toBeTruthy()
    pending.resolve(Response.json({ error: 'No open invoice' }, { status: 404 }))
    await advance()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('waits for a slow check to finish before scheduling the next one', async () => {
    const first = Promise.withResolvers<Response>()
    const request = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(payment('in_test', 'success'))
    vi.stubGlobal('fetch', request)
    render(alertFor(processing('in_test')))
    await advance(60_000)
    expect(request).toHaveBeenCalledOnce()
    first.resolve(payment('in_test', 'processing'))
    await advance()
    expect(screen.getByText('Payment processing')).toBeVisible()
    await advance(30_000)
    expect(screen.getByText('Payment success')).toBeVisible()
    await advance(60_000)
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('stops polling when a manual refresh reaches a terminal state', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(payment('in_test', 'processing'))
      .mockResolvedValueOnce(payment('in_test', 'warning'))
    vi.stubGlobal('fetch', request)
    render(alertFor(processing('in_test')))
    await advance()
    fireEvent.click(screen.getByRole('button', { name: 'Refresh status' }))
    await advance()
    expect(screen.getByRole('alert')).toHaveTextContent('Payment warning')
    await advance(60_000)
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('ignores a late response from the previous invoice', async () => {
    const first = Promise.withResolvers<Response>()
    const request = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(payment('in_new', 'success'))
    vi.stubGlobal('fetch', request)
    const { rerender } = render(alertFor(processing('in_old')))
    await advance()
    rerender(alertFor(processing('in_new')))
    await advance()
    first.resolve(payment('in_old', 'processing'))
    await advance()
    expect(screen.getByText('in_new')).toBeInTheDocument()
    expect(screen.queryByText('in_old')).not.toBeInTheDocument()
    expect(request.mock.calls[0]?.[1]?.signal?.aborted).toBeTruthy()
  })

  it('shows a retry for an invalid status without resubmitting the payment', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(payment('in_test', 'success'))
    vi.stubGlobal('fetch', request)
    render(alertFor(processing('in_test')))
    await advance()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await advance()
    expect(screen.getByText('Payment success')).toBeVisible()
    expect(request.mock.calls.map(([url]) => url)).toStrictEqual([
      '/api/payment-status?invoiceId=in_test',
      '/api/payment-status?invoiceId=in_test',
    ])
  })
})
