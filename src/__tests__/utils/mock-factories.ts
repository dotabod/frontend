import type { Session } from 'next-auth'
import type { SessionContextValue } from 'next-auth/react'
import { vi } from 'vitest'

type AuthenticatedSession = Extract<SessionContextValue, { status: 'authenticated' }>

export const createMockSession = function createMockSession(
  overrides?: Partial<Session>,
): AuthenticatedSession {
  const session = {
    expires: '1',
    user: {
      email: 'test@example.com',
      id: 'user-123',
      image: 'https://example.com/avatar.png',
      isImpersonating: false,
      locale: 'en',
      name: 'Test User',
      scope: '',
      twitchId: 'twitch-123',
    },
    ...overrides,
  } satisfies Session

  return {
    data: session,
    status: 'authenticated',
    update: vi.fn<AuthenticatedSession['update']>().mockResolvedValue(session),
  }
}
