import type { Session } from 'next-auth'
import type { SessionContextValue } from 'next-auth/react'
import type { NextRouter } from 'next/router'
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

export const createMockRouter = function createMockRouter(
  overrides?: Partial<NextRouter>,
): NextRouter {
  return {
    asPath: '',
    back: vi.fn<NextRouter['back']>(),
    basePath: '',
    beforePopState: vi.fn<NextRouter['beforePopState']>(),
    events: {
      emit: vi.fn<NextRouter['events']['emit']>(),
      off: vi.fn<NextRouter['events']['off']>(),
      on: vi.fn<NextRouter['events']['on']>(),
    },
    forward: vi.fn<NextRouter['forward']>(),
    isFallback: false,
    isLocaleDomain: false,
    isPreview: false,
    isReady: true,
    pathname: '/dashboard',
    prefetch: vi.fn<NextRouter['prefetch']>(),
    push: vi.fn<NextRouter['push']>(),
    query: {},
    reload: vi.fn<NextRouter['reload']>(),
    replace: vi.fn<NextRouter['replace']>(),
    route: '',
    ...overrides,
  } satisfies NextRouter
}
