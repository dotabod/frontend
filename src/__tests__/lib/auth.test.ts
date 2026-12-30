import { beforeEach, describe, expect, it, vi } from 'vitest'

// oxlint-disable-next-line anti-slop/no-module-mocking -- Simulates the API-route initialization failure that previously took down the auth module through a circular import.
vi.mock(import('@/app/api/get-moderated-channels/route'), () => {
  throw new Error('Auth must not initialize the moderated-channels API route')
})

describe('auth configuration', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv('NEXTAUTH_SECRET', 'test-nextauth-secret')
    vi.stubEnv('TWITCH_CLIENT_ID', 'test-twitch-client-id')
    vi.stubEnv('TWITCH_CLIENT_SECRET', 'test-twitch-client-secret')
  })

  it('initializes without loading API routes that depend on auth', async () => {
    const { authOptions } = await import('@/lib/auth')

    expect(authOptions.providers).toHaveLength(2)
  })

  it('diagnoses a failed database connection without printing the Twitch profile', async () => {
    const { authOptions } = await import('@/lib/auth')
    const log = vi.spyOn(console, 'error').mockReturnValue()
    try {
      authOptions.logger?.error?.('OAUTH_PARSE_PROFILE_ERROR', {
        OAuthProfile: { email: 'private@example.com' },
        error: Object.assign(new Error('private-host'), { errorCode: 'P1001' }),
      })
      expect(log).toHaveBeenCalledExactlyOnceWith(
        '[next-auth][error][OAUTH_PARSE_PROFILE_ERROR]',
        'Twitch sign-in reached the profile step but could not connect to the database',
      )
    } finally {
      log.mockRestore()
    }
  })
})
