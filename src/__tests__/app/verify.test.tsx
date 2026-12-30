import { act, render, screen } from '@testing-library/react'
import { App } from 'antd'
import { SessionContext } from 'next-auth/react'
import { StrictMode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createMockSession } from '@/__tests__/utils/mock-factories'
import { Navigation } from '@/__tests__/utils/navigation'
import VerifyPage from '@/app/(site)/(default)/verify/verify-page'
import { SubscriptionContext } from '@/hooks/use-subscription'

const subscription = { isLoading: false, isSubscribed: false, subscription: null }
const steamQuery = (signature: string) => ({
  'openid.ns': 'test-namespace',
  'openid.response_nonce': 'test-nonce',
  'openid.sig': signature,
})

describe('Steam verification callbacks', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('reuses each pending callback and finishes even if the address does not change', async () => {
    const first = Promise.withResolvers<Response>()
    const second = Promise.withResolvers<Response>()
    const request = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockResolvedValueOnce(Response.json({ linked: false }))
    vi.stubGlobal('fetch', request)
    const replace = vi.spyOn(window.history, 'replaceState').mockReturnValue()
    const session = createMockSession()
    const page = (query: Record<string, string>) => (
      <StrictMode>
        <SessionContext.Provider value={session}>
          <Navigation pathname='/verify' search={new URLSearchParams(query).toString()}>
            <App>
              <SubscriptionContext.Provider value={subscription}>
                <VerifyPage />
              </SubscriptionContext.Provider>
            </App>
          </Navigation>
        </SessionContext.Provider>
      </StrictMode>
    )

    const firstRoute = steamQuery('first')
    const secondRoute = steamQuery('second')
    const { rerender } = render(page(firstRoute))
    rerender(page(secondRoute))
    rerender(page(firstRoute))
    const validations = [firstRoute, secondRoute].map((query) => [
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
    expect(replace).toHaveBeenCalledExactlyOnceWith(null, '', '/verify')
    rerender(page(firstRoute))
    expect(request.mock.calls).toStrictEqual([...validations, ['/api/steam/get-linked-account']])
  })
})
