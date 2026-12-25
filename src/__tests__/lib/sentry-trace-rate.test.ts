import { captureException, flush, getClient, startInactiveSpan } from '@sentry/nextjs'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { traceSampleRate } from '@/lib/sentry-trace-rate'

describe(traceSampleRate, () => {
  it.each([
    ['/overlay/made-up-id', 0],
    ['/overlay', 0.5],
    ['/dashboard', 0.5],
  ])('samples %s at %d', (path, rate) => {
    expect(traceSampleRate(path)).toBe(rate)
  })
})

describe('sentry on an overlay', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it('sends errors but no request spans', async () => {
    // The lowest roll, so any rate above 0 would record the span.
    vi.spyOn(Math, 'random').mockReturnValue(0)
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', 'http://public@127.0.0.1:9321/1')
    window.history.replaceState(null, '', '/overlay/made-up-id')
    await import('@/instrumentation-client')

    const transport = getClient()?.getTransport()
    if (transport === undefined) {
      throw new Error('Sentry did not start')
    }
    const send = vi.spyOn(transport, 'send').mockResolvedValue({})

    const span = startInactiveSpan({ name: 'GET /api/settings' })
    expect(span.isRecording()).toBeFalsy()
    span.end()
    captureException(new Error('overlay broke'))
    await flush(2000)

    const sent = JSON.stringify(send.mock.calls)
    expect(sent).toContain('overlay broke')
    expect(sent).not.toMatch(/"type":"(?:span|transaction)"/u)
  })
})
