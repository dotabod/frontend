import { MantineProvider } from '@mantine/core'
import { render } from '@testing-library/react'
import { App, ConfigProvider } from 'antd'
import { SessionProvider } from 'next-auth/react'
import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime'
import type { ReactNode } from 'react'
import { SWRConfig } from 'swr'
import { vi } from 'vitest'

import { createMockRouter, createMockSession } from '@/__tests__/utils/mock-factories'
import { SubscriptionProvider } from '@/contexts/subscription-context'
import { SubscriptionProviderMain } from '@/hooks/subscription-provider'

interface Patch {
  body: string
  respond: (status?: number) => void
  url: string
}

interface Snapshot {
  accounts?: object[]
  mmr?: number
  settings?: { key: string; value: unknown }[]
}

/** Answers reads at once and holds each PATCH until the test responds, like a slow server. */
export const stubSettingsApi = ({ accounts = [], mmr = 0, settings = [] }: Snapshot = {}) => {
  const patches: Patch[] = []
  const lost: string[] = []
  const reads = new Map<string, object | null>(
    Object.entries({
      '/api/settings': {
        mmr,
        settings,
        stream_online: true,
        subscription: { status: 'ACTIVE', tier: 'PRO' },
      },
      '/api/settings/accounts': { accounts },
      '/api/settings/betsInfo': null,
    }),
  )

  vi.stubGlobal(
    'fetch',
    async (input: string, init?: Omit<RequestInit, 'body'> & { body?: string }) => {
      if (init?.method !== 'PATCH') {
        const read = reads.get(input)
        return read === undefined ? new Response(null, { status: 404 }) : Response.json(read)
      }
      const { promise, reject, resolve } = Promise.withResolvers<Response>()
      init.signal?.addEventListener('abort', () => {
        lost.push(input)
        reject(new DOMException('The user aborted a request.', 'AbortError'))
      })
      patches.push({
        body: init.body ?? '',
        respond: (status = 200) => {
          resolve(new Response(null, { status }))
        },
        url: input,
      })
      return await promise
    },
  )
  return { lost, patches }
}

export const renderDashboard = (children: ReactNode) => {
  const cache = new Map()
  const router = createMockRouter()
  const { data: session } = createMockSession()
  const page = (content: ReactNode) => (
    <RouterContext.Provider value={router}>
      <SessionProvider session={session} refetchOnWindowFocus={false}>
        <SWRConfig value={{ provider: () => cache }}>
          <SubscriptionProviderMain>
            <SubscriptionProvider>
              <ConfigProvider theme={{ token: { motion: false } }}>
                <MantineProvider>
                  <App>{content}</App>
                </MantineProvider>
              </ConfigProvider>
            </SubscriptionProvider>
          </SubscriptionProviderMain>
        </SWRConfig>
      </SessionProvider>
    </RouterContext.Provider>
  )
  const { rerender } = render(page(children))
  return {
    /** Client navigation: the page's controls go away, the app around them stays. */
    leave: () => {
      rerender(page(<p>Another page</p>))
    },
  }
}
