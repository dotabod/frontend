import type { AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime'
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime'
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime'
import type { ReactNode } from 'react'
import { vi } from 'vitest'

export const createMockRouter = (overrides?: Partial<AppRouterInstance>): AppRouterInstance => ({
  bfcacheId: 'test',
  back: vi.fn<AppRouterInstance['back']>(),
  forward: vi.fn<AppRouterInstance['forward']>(),
  prefetch: vi.fn<AppRouterInstance['prefetch']>(),
  push: vi.fn<AppRouterInstance['push']>(),
  refresh: vi.fn<AppRouterInstance['refresh']>(),
  replace: vi.fn<AppRouterInstance['replace']>(),
  ...overrides,
})

const noParams = {}

interface NavigationProps {
  children: ReactNode
  params?: Record<string, string | string[]>
  pathname?: string
  router?: AppRouterInstance
  search?: string
}

/** Supplies what next/navigation's hooks read. */
export const Navigation = ({
  children,
  params = noParams,
  pathname = '/dashboard',
  router = createMockRouter(),
  search = '',
}: NavigationProps) => (
  <AppRouterContext value={router}>
    <PathnameContext value={pathname}>
      <PathParamsContext value={params}>
        <SearchParamsContext value={new URLSearchParams(search)}>{children}</SearchParamsContext>
      </PathParamsContext>
    </PathnameContext>
  </AppRouterContext>
)
