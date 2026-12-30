import { describe, expect, it } from 'vitest'

import { nameUserAgent } from '@/lib/server/name-user-agent'

const page = (headers: Record<string, string> = {}) =>
  new Request('https://dotabod.com/streamer', { headers })

describe('requests without a User-Agent', () => {
  it.each<Record<string, string>>([{}, { 'user-agent': '' }])(
    'are named, so vinext keeps page tags in the head (%#)',
    (headers) => {
      const named = nameUserAgent(page({ ...headers, accept: 'text/html' }))

      expect(named.headers.get('user-agent')).toBe('unknown')
      expect(named.headers.get('accept')).toBe('text/html')
      expect(named.url).toBe('https://dotabod.com/streamer')
    },
  )

  it('leaves other page requests alone', () => {
    const request = page({ 'user-agent': 'Mozilla/5.0' })
    expect(nameUserAgent(request)).toBe(request)
  })

  it('leaves writes alone, which include signed webhooks', () => {
    const request = new Request('https://dotabod.com/api/webhooks/paypal', {
      body: '{}',
      method: 'POST',
    })
    expect(nameUserAgent(request)).toBe(request)
  })
})
