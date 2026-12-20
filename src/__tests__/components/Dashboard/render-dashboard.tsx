import { MantineProvider } from '@mantine/core'
import { render } from '@testing-library/react'
import { App, ConfigProvider } from 'antd'
import { SessionContext } from 'next-auth/react'
import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime'
import type { NextRouter } from 'next/router'
import type { ReactElement } from 'react'
import { SWRConfig } from 'swr'
import type { SWRConfiguration } from 'swr'
import { vi } from 'vitest'

import { createMockRouter, createMockSession } from '@/__tests__/utils/mock-factories'
import { SubscriptionProvider } from '@/contexts/subscription-context'
import { SubscriptionProviderMain } from '@/hooks/subscription-provider'
import type { SubscriptionRow } from '@/utils/subscription'

export const dashboardEnvironment = () => {
  // The server-side route guard validates these at import time.
  vi.stubEnv('TWITCH_CLIENT_ID', 'test-client')
  vi.stubEnv('TWITCH_CLIENT_SECRET', 'test-secret')
  vi.stubEnv('NEXTAUTH_SECRET', 'test-auth')
}

const subscriptionFor = (status: SubscriptionRow['status']): SubscriptionRow => ({
  cancelAtPeriodEnd: false,
  createdAt: new Date('2026-10-01T00:00:00.000Z'),
  currentPeriodEnd: new Date('2099-11-01T00:00:00.000Z'),
  id: 'sub_test',
  isGift: false,
  metadata: {},
  status,
  stripeCustomerId: 'cus_test',
  stripePriceId: 'price_monthly',
  stripeSubscriptionId: 'sub_test',
  tier: 'PRO',
  transactionType: 'RECURRING',
  updatedAt: new Date('2026-11-01T00:00:00.000Z'),
  userId: 'user_test',
})

interface DashboardOptions {
  role?: 'user' | 'admin'
  isImpersonating?: boolean
  router?: NextRouter
  status?: SubscriptionRow['status']
  fallback?: SWRConfiguration['fallback']
}

export const renderDashboard = (
  page: ReactElement,
  {
    role = 'user',
    isImpersonating = false,
    router = createMockRouter(),
    status,
    fallback,
  }: DashboardOptions = {},
) => {
  const session = createMockSession()
  session.data.user = {
    ...session.data.user,
    image: '/avatar.png',
    isImpersonating,
    role,
    twitchId: '',
  }
  const cache = {
    '/api/notifications?includeRead=true': { hasLifetime: false, notifications: [] },
    '/api/settings': { settings: [], subscription: status ? subscriptionFor(status) : null },
    '/api/settings/accounts': { accounts: [] },
    ...fallback,
  }
  return render(
    <SessionContext.Provider value={session}>
      <RouterContext.Provider value={router}>
        <SWRConfig value={{ fallback: cache, provider: () => new Map(), revalidateOnMount: false }}>
          <MantineProvider>
            <ConfigProvider theme={{ token: { motion: false } }}>
              <App>
                <SubscriptionProviderMain>
                  <SubscriptionProvider>{page}</SubscriptionProvider>
                </SubscriptionProviderMain>
              </App>
            </ConfigProvider>
          </MantineProvider>
        </SWRConfig>
      </RouterContext.Provider>
    </SessionContext.Provider>,
  )
}
