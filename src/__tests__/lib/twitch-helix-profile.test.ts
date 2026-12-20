import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { twitchHelixProfile } from '@/lib/twitch-helix-profile'

const oidcProfile = {
  email: 'info@example.com',
  picture: 'https://example.com/pic.png',
  preferred_username: 'TECHLEED',
  sub: '32474777',
}

describe(twitchHelixProfile, () => {
  beforeEach(() => {
    vi.stubEnv('TWITCH_CLIENT_ID', 'test-client-id')
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns the helix login as `name` and helix display_name as `displayName`', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        Response.json({ data: [{ display_name: 'TECHLEED', id: '32474777', login: 'techleed' }] }),
      )

    const user = await twitchHelixProfile(oidcProfile, 'access-token-123')

    expect(user).toStrictEqual({
      displayName: 'TECHLEED',
      email: 'info@example.com',
      id: '32474777',
      image: 'https://example.com/pic.png',
      name: 'techleed',
    })

    // Sanity-check that the correct Twitch endpoint was hit with the right headers.
    const [[url, init]] = fetchMock.mock.calls
    expect(url).toBe('https://api.twitch.tv/helix/users')
    expect(init?.headers).toMatchObject({
      Authorization: 'Bearer access-token-123',
      'Client-Id': 'test-client-id',
    })
  })

  it('falls back to preferred_username (lowercased) for name when Helix returns no data', async () => {
    // Defensive fallback: if /helix/users misbehaves (rate limit, malformed
    // response, scope issue), we still create a row rather than crashing the
    // signin flow. The backend handleNewUser will fix `name`/`displayName` on
    // the first INSERT:accounts event.
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ data: [] }))

    const user = await twitchHelixProfile(oidcProfile, 'tok')

    expect(user.id).toBe('32474777')
    expect(user.name).toBe('techleed')
    expect(user.displayName).toBe('TECHLEED')
  })

  it('falls back when Helix returns a non-2xx response', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 503 }))

    const user = await twitchHelixProfile(oidcProfile, 'tok')

    expect(user.name).toBe('techleed')
    expect(user.displayName).toBe('TECHLEED')
  })

  it('falls back when the fetch itself throws (network blip)', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('ECONNRESET'))

    const user = await twitchHelixProfile(oidcProfile, 'tok')

    expect(user.name).toBe('techleed')
    expect(user.displayName).toBe('TECHLEED')
  })

  it('preserves Unicode display names (e.g. Japanese kanji) and uses the ASCII login for `name`', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({ data: [{ display_name: 'カンジ', id: '999', login: 'kanjistreamer' }] }),
    )

    const user = await twitchHelixProfile({ preferred_username: 'カンジ', sub: '999' }, 'tok')

    expect(user.name).toBe('kanjistreamer')
    expect(user.displayName).toBe('カンジ')
  })
})
