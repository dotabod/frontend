import { afterEach, describe, expect, it, vi } from 'vitest'

// oxlint-disable-next-line anti-slop/no-module-mocking -- Nothing is faked. Vitest resolves the package to its server build, and this swaps in the one browsers get.
vi.mock(
  import('@sentry/nextjs'),
  async () =>
    await vi.importActual<typeof import('@sentry/nextjs')>(
      '../../../node_modules/@sentry/nextjs/build/cjs/index.client.js',
    ),
)

const ID = 'made-up-overlay-id'
const EMAIL = 'someone%40example.com'

const addNextData = () => {
  const nextData = document.createElement('script')
  nextData.id = '__NEXT_DATA__'
  nextData.type = 'application/json'
  nextData.textContent = JSON.stringify({
    page: '/overlay/[userId]',
    props: {},
    query: { userId: ID },
  })
  document.head.append(nextData)
}

describe('what the browser SDK sends', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    document.querySelector('#__NEXT_DATA__')?.remove()
    window.history.replaceState(null, '', '/')
  })

  it('has no overlay ID or email in page-load spans, request spans or errors', async () => {
    const send = vi
      .fn<(url: string, options?: RequestInit) => Promise<Response>>()
      .mockImplementation(async () => await Promise.resolve(new Response('{}')))
    vi.stubGlobal('fetch', send)
    vi.stubEnv('SENTRY_DSN', 'https://key@sentry.example.com/1')
    vi.spyOn(Math, 'random').mockReturnValue(0)
    addNextData()

    // Overlays are not traced, so start on a page that is and move to the overlay URL.
    window.history.replaceState(null, '', '/dashboard')
    await import('@/instrumentation-client')
    window.history.replaceState(null, '', `/overlay/${ID}`)
    const { captureException, flush, getActiveSpan } = await import('@sentry/nextjs')
    const pageLoad = getActiveSpan()
    await fetch(`/api/settings?id=${ID}`)
    await fetch(`https://chat.example.com/visitor?email=${EMAIL}&languageId=en-US`)
    window.history.pushState(null, '', `/overlay/${ID}?tab=1`)
    captureException(new Error(`could not load /overlay/${ID}`))
    pageLoad?.end()

    const readSent = async () => {
      await flush(2000)
      const bodies = send.mock.calls
        .filter(
          ([url]) => new URL(url, window.location.href).origin === 'https://sentry.example.com',
        )
        .map(async ([, options]) => await new Response(options?.body).text())
      const sent = await Promise.all(bodies)
      return sent.join('\n')
    }
    // Request spans stay open for a moment while the SDK waits for their timings.
    const output = await vi.waitFor(
      async () => {
        const text = await readSent()
        if (text.split('"http.client"').length < 3) {
          throw new Error('The request spans have not been sent yet')
        }
        return text
      },
      { interval: 100, timeout: 5000 },
    )
    const expected = [
      '"pageload"',
      '"category":"navigation"',
      'could not load /overlay/[Filtered]',
      '/api/settings?id=[Filtered]',
      'email=[Filtered]&languageId=en-US',
    ]
    expect(expected.filter((text) => !output.includes(text))).toStrictEqual([])
    expect(output).not.toContain(ID)
    expect(output).not.toContain(EMAIL)
  })
})
