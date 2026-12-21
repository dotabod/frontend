import { act, render, screen } from '@testing-library/react'
import { App } from 'antd'
import { SessionContext } from 'next-auth/react'
import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime'
import type { NextRouter } from 'next/router'
import { StrictMode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createMockRouter, createMockSession } from '@/__tests__/utils/mock-factories'
import { SubscriptionContext } from '@/hooks/use-subscription'
import VerifyPage from '@/pages/verify'

const subscription = { isLoading: false, isSubscribed: false, subscription: null }
const steamQuery = (signature: string) => ({
  'openid.ns': 'test-namespace',
  'openid.response_nonce': 'test-nonce',
  'openid.sig': signature,
})

describe('Steam verification callbacks', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('reuses each pending callback and finishes even if shallow navigation is cancelled', async () => {
    const first = Promise.withResolvers<Response>()
    const second = Promise.withResolvers<Response>()
    const request = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockResolvedValueOnce(Response.json({ linked: false }))
    vi.stubGlobal('fetch', request)
    const replace = vi.fn<NextRouter['replace']>().mockResolvedValue(false)
    const session = createMockSession()
    const page = (router: NextRouter) => (
      <StrictMode>
        <SessionContext.Provider value={session}>
          <RouterContext.Provider value={router}>
            <App>
              <SubscriptionContext.Provider value={subscription}>
                <VerifyPage />
              </SubscriptionContext.Provider>
            </App>
          </RouterContext.Provider>
        </SessionContext.Provider>
      </StrictMode>
    )

    const firstRoute = createMockRouter({ query: steamQuery('first'), replace })
    const secondRoute = createMockRouter({ query: steamQuery('second'), replace })
    const { rerender } = render(page(firstRoute))
    rerender(page(secondRoute))
    rerender(page(firstRoute))
    const validations = [firstRoute, secondRoute].map(({ query }) => [
      '/api/steam/validate-auth',
      {
        body: JSON.stringify(query),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      },
    ])
    expect(request.mock.calls).toStrictEqual(validations)

    await act(async () => {
      second.resolve(Response.json({ steam32Id: '222' }))
      await second.promise
    })
    expect(replace).not.toHaveBeenCalled()

    await act(async () => {
      first.resolve(Response.json({ steam32Id: '111' }))
      await first.promise
    })
    const button = await screen.findByRole('button', { name: 'Authenticate with Steam' })
    expect(button).toBeVisible()
    expect(replace).toHaveBeenCalledExactlyOnceWith('/verify', undefined, { shallow: true })
    rerender(page(firstRoute))
    expect(request.mock.calls).toStrictEqual([...validations, ['/api/steam/get-linked-account']])
  })
})
