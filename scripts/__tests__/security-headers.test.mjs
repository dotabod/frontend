// @vitest-environment node
import { matchHeaders } from 'vinext/config/config-matchers'
import { describe, expect, it } from 'vitest'

import { createInstallResponse } from '../../src/lib/install-script'

// Loaded by URL so typecheck does not pull the whole config into its program.
const configUrl = new URL('../../next.config.mjs', import.meta.url).href
const { default: nextConfig } = await import(configUrl)
const rules = await nextConfig.headers()

/** The headers vinext would add to a response for this path. */
const headersFor = (pathname) => {
  const context = { cookies: {}, headers: new Headers(), host: '', query: new URLSearchParams() }
  return Object.fromEntries(
    matchHeaders(pathname, rules, context).map(({ key, value }) => [key, value]),
  )
}

const everywhere = {
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=2592000',
  'X-Content-Type-Options': 'nosniff',
}
const framing = "frame-ancestors 'self'; base-uri 'self'; object-src 'none'"

describe('security headers', () => {
  it.each(['/', '/overlay', '/dashboard', '/dashboard/billing', '/api/settings', '/someone'])(
    'keeps other sites from framing %s',
    (pathname) => {
      expect(headersFor(pathname)).toMatchObject({
        ...everywhere,
        'Content-Security-Policy': framing,
      })
    },
  )

  it.each(['/overlay/abc123', '/overlay/abc123/widget'])('lets %s be framed', (pathname) => {
    const headers = headersFor(pathname)
    expect(headers).toMatchObject(everywhere)
    expect(headers).not.toHaveProperty('Content-Security-Policy')
  })

  it('repeats them on the install script, which the Worker serves without the config', () => {
    const response = createInstallResponse(new Request('https://dotabod.com/api/install'), '')
    expect(Object.fromEntries(response.headers)).toMatchObject({
      'content-security-policy': framing,
      'referrer-policy': everywhere['Referrer-Policy'],
      'strict-transport-security': everywhere['Strict-Transport-Security'],
      'x-content-type-options': everywhere['X-Content-Type-Options'],
    })
  })
})
