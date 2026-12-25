import { describe, expect, it } from 'vitest'

import { redactEvent, redactOverlayId, redactSpan } from '@/lib/sentry-url-privacy'

const ID = 'made-up-overlay-id'
const site = 'https://example.com'

describe(redactOverlayId, () => {
  it.each([
    [`${site}/overlay/${ID}`, `${site}/overlay/[Filtered]`],
    [`${site}/overlay/${ID}/widget?a=1#b`, `${site}/overlay/[Filtered]/widget?a=1#b`],
    [`http://localhost:3000/overlay/${ID}?a=1`, 'http://localhost:3000/overlay/[Filtered]?a=1'],
    [`/overlay/${ID}`, '/overlay/[Filtered]'],
    [`app:///overlay/${ID}`, 'app:///overlay/[Filtered]'],
    [`at run (${site}/overlay/${ID}:4:2)`, `at run (${site}/overlay/[Filtered]:4:2)`],
    [`GET /api/settings?id=${ID}`, 'GET /api/settings?id=[Filtered]'],
    [`${site}/api/settings?a=1&id=${ID}&b=2`, `${site}/api/settings?a=1&id=[Filtered]&b=2`],
    [`/api/settings?id=${ID}&id=${ID}`, '/api/settings?id=[Filtered]&id=[Filtered]'],
    [`/overlay/${ID} then /overlay/${ID}`, '/overlay/[Filtered] then /overlay/[Filtered]'],
  ])('redacts %s', (text, expected) => {
    expect(redactOverlayId(text)).toBe(expected)
    expect(redactOverlayId(expected)).toBe(expected)
  })

  it.each([
    '/overlay',
    '/overlay/',
    `${site}/overlay`,
    `${site}/overlay?tab=1`,
    '/overlay/[userId]',
    `${site}/images/overlay/minimap/map.png`,
    '/images/overlay/finding-match.png',
    '/api/settings',
    '/api/settings/locale',
    '/api/settings?hero_id=12&languageId=en-US',
    '/api/get-language-progress?languageId=en-US',
    '/someone/set/5?hero_id=12&id=7',
    '/dashboard?id=7',
  ])('keeps %s', (text) => {
    expect(redactOverlayId(text)).toBe(text)
  })
})

describe(redactSpan, () => {
  it('redacts every URL field and leaves the rest', () => {
    const span = redactSpan({
      attributes: {
        'http.query': `?id=${ID}`,
        'http.request.header.referer': [`${site}/overlay/${ID}`],
        'http.response.status_code': 200,
        'http.url': `${site}/api/settings?id=${ID}`,
        'sentry.segment.name': `/overlay/${ID}`,
        'url.full': `${site}/api/settings?id=${ID}`,
        'url.path': '/api/settings',
        'url.query': `a=1&id=${ID}`,
      },
      name: `GET /overlay/${ID}`,
      span_id: 'span',
    })
    expect(JSON.stringify(span)).not.toContain(ID)
    expect(span).toMatchObject({
      attributes: { 'http.response.status_code': 200, 'url.query': 'a=1&id=[Filtered]' },
      name: 'GET /overlay/[Filtered]',
      span_id: 'span',
    })
  })

  it('redacts the overlay route parameter', () => {
    expect(redactSpan({ attributes: { userId: ID }, name: '/overlay/[userId]' })).toStrictEqual({
      attributes: { userId: '[Filtered]' },
      name: '/overlay/[userId]',
    })
  })

  it('keeps the query of other routes', () => {
    const span = {
      attributes: { 'url.path': '/api/heroes', 'url.query': 'id=7&hero_id=12&languageId=en-US' },
      name: 'GET /api/heroes',
    }
    expect(redactSpan(span)).toStrictEqual(span)
  })
})

describe(redactEvent, () => {
  it('redacts every URL field without touching grouping or SDK metadata', () => {
    const sdkProcessingMetadata = { self: {} }
    sdkProcessingMetadata.self = sdkProcessingMetadata
    const event = redactEvent({
      breadcrumbs: [
        { data: { status_code: 500, url: `/api/settings?id=${ID}` } },
        { data: { from: '/overlay', to: `/overlay/${ID}` } },
        { message: `failed ${site}/overlay/${ID}` },
      ],
      contexts: { nextjs: { request_path: `/overlay/${ID}` } },
      exception: {
        values: [
          {
            stacktrace: { frames: [{ filename: `app:///overlay/${ID}`, lineno: 3 }] },
            type: 'Error',
            value: `GET /api/settings?id=${ID} failed`,
          },
        ],
      },
      extra: { url: `/overlay/${ID}` },
      fingerprint: ['custom'],
      logentry: { message: `/overlay/${ID}` },
      message: `/overlay/${ID}`,
      request: {
        headers: { Referer: `${site}/overlay/${ID}` },
        query_string: `id=${ID}`,
        url: `${site}/api/settings`,
      },
      sdkProcessingMetadata,
      tags: { url: `/overlay/${ID}` },
      transaction: `/overlay/${ID}`,
    })
    const { sdkProcessingMetadata: metadata, ...sent } = event
    expect(JSON.stringify(sent)).not.toContain(ID)
    expect(metadata).toBe(sdkProcessingMetadata)
    expect(sent.fingerprint).toStrictEqual(['custom'])
    expect(sent.exception.values[0]).toMatchObject({
      stacktrace: { frames: [{ filename: 'app:///overlay/[Filtered]', lineno: 3 }] },
      type: 'Error',
    })
  })

  it('does not add fields the event lacked', () => {
    expect(redactEvent({ message: 'plain' })).toStrictEqual({ message: 'plain' })
  })
})
