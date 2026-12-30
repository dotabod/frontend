import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The reload guard is module state, so each test loads fresh copies of the modules.
const loadHooks = async () => {
  vi.resetModules()
  const { useSubscription } = await import('@/hooks/use-subscription')
  const { useSubscriptionContext } = await import('@/contexts/subscription-context')
  return { useSubscription, useSubscriptionContext }
}

const reloadAttempts = () => sessionStorage.getItem('dotabod:chunk-reload-attempts')

describe('subscription hooks rendered without their providers', () => {
  beforeEach(() => {
    sessionStorage.clear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(window.location, 'reload').mockImplementation(() => {})
  })

  it('reloads the page when useSubscription has no provider', async () => {
    const { useSubscription } = await loadHooks()

    expect(() => renderHook(() => useSubscription())).toThrow(
      'useSubscription must be used within SubscriptionProvider',
    )
    expect(reloadAttempts()).toBe('1')
  })

  it('reloads the page when useSubscriptionContext has no provider', async () => {
    const { useSubscriptionContext } = await loadHooks()

    expect(() => renderHook(() => useSubscriptionContext())).toThrow(
      'useSubscriptionContext must be used within a SubscriptionProvider',
    )
    expect(reloadAttempts()).toBe('1')
  })

  it('starts only one reload when several hooks find no provider', async () => {
    const { useSubscription, useSubscriptionContext } = await loadHooks()

    expect(() => renderHook(() => useSubscription())).toThrow('useSubscription must be used')
    expect(() => renderHook(() => useSubscriptionContext())).toThrow(
      'useSubscriptionContext must be used',
    )
    expect(reloadAttempts()).toBe('1')
  })
})
