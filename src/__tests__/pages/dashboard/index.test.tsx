// @ts-nocheck
import { fireEvent, render, screen } from '@testing-library/react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/router'
import useSWR from 'swr'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  createMockRouter,
  createMockSession,
  createMockSWR,
} from '@/__tests__/utils/mock-factories'
import { SETUP_SIGNAL_KEYS } from '@/lib/setup-signal-keys'
import SetupPage from '@/pages/dashboard/index'

// Mock the dependencies
vi.mock('next-auth/react', () => ({
  useSession: vi.fn(),
}))

vi.mock('next/router', () => ({
  useRouter: vi.fn(),
}))

vi.mock('swr', () => ({
  default: vi.fn(),
  useSWRConfig: () => ({
    mutate: vi.fn(),
  }),
}))

vi.mock('@/lib/track', () => ({
  useTrack: () => vi.fn(),
}))

vi.mock('@/lib/server/dashboard-access', () => ({
  requireDashboardAccess: vi.fn(() => async () => ({ props: {} })),
}))

// Mock environment variables
vi.mock('@/utils/env', () => ({
  env: {
    NEXT_PUBLIC_STRIPE_PRO_ANNUAL_PRICE_ID: 'price_annual_123',
    NEXT_PUBLIC_STRIPE_PRO_LIFETIME_PRICE_ID: 'price_lifetime_123',
    NEXT_PUBLIC_STRIPE_PRO_MONTHLY_PRICE_ID: 'price_monthly_123',
    STRIPE_WEBHOOK_SECRET: 'whsec_test_secret',
  },
}))
vi.mock('@/utils/subscription', () => ({
  GRACE_PERIOD_END: new Date(),
  PRICE_IDS: [
    {
      annual: 'price_free_annual',
      monthly: 'price_free_monthly',
      name: 'Free',
      tier: 'FREE',
    },
    {
      annual: 'price_pro_annual',
      monthly: 'price_pro_monthly',
      name: 'Pro',
      tier: 'PRO',
    },
  ],
  SUBSCRIPTION_TIERS: {
    FREE: 'FREE',
    PRO: 'PRO',
  },
  getRequiredTier: vi.fn().mockReturnValue('FREE'),
  isInGracePeriod: vi.fn().mockReturnValue(false),
}))

vi.mock('@/hooks/use-subscription', () => ({
  useFeatureAccess: () => ({
    hasAccess: true,
    requiredTier: 'FREE',
  }),
  useSubscription: vi.fn().mockReturnValue({
    isLoading: false,
    subscription: {
      cancelAtPeriodEnd: false,
      canceledAt: null,
      currentPeriodEnd: new Date(),
      currentPeriodStart: new Date(),
      id: 'sub-123',
      isGift: false,
      status: 'ACTIVE',
      stripeCustomerId: 'cus-123',
      stripePriceId: 'price-123',
      stripeSubscriptionId: 'sub-123',
      tier: 'PRO',
      userId: 'user-123',
    },
  }),
}))

vi.mock('@/components/Dashboard/dashboard-shell', () => ({
  default: ({ children }) => <div data-testid='dashboard-shell'>{children}</div>,
}))

// Mock components that might cause issues
vi.mock('@/components/Dashboard/chat-bot', () => ({
  default: () => <div data-testid='chat-bot'>Chat Bot</div>,
}))

vi.mock('@/components/Dashboard/export-cfg', () => ({
  default: () => <div data-testid='export-cfg'>Export CFG</div>,
}))

vi.mock('@/components/Dashboard/obs-overlay', () => ({
  default: () => <div data-testid='obs-overlay'>OBS Overlay</div>,
}))

// Mock canvas-confetti
vi.mock('canvas-confetti', () => ({
  default: vi.fn(),
}))

// Mock contexts
vi.mock('@/contexts/subscription-context', () => ({
  useSubscriptionContext: () => ({
    isLoading: false,
    subscription: {
      cancelAtPeriodEnd: false,
      canceledAt: null,
      currentPeriodEnd: new Date(),
      currentPeriodStart: new Date(),
      id: 'sub-123',
      isGift: false,
      status: 'ACTIVE',
      stripeCustomerId: 'cus-123',
      stripePriceId: 'price-123',
      stripeSubscriptionId: 'sub-123',
      tier: 'PRO',
      userId: 'user-123',
    },
  }),
}))

describe('Dashboard Index Page', () => {
  beforeEach(() => {
    vi.resetAllMocks()

    // Mock useSession
    vi.mocked(useSession).mockReturnValue(createMockSession())

    // Mock useRouter
    vi.mocked(useRouter).mockReturnValue(createMockRouter())

    // Mock useSWR
    vi.mocked(useSWR).mockReturnValue(createMockSWR())
  })

  it('renders the dashboard page', () => {
    render(<SetupPage />)
    expect(screen.getByRole('heading', { name: 'Stream setup' })).toBeInTheDocument()
    expect(screen.getByTestId('chat-bot')).toBeInTheDocument()
  })

  it('keeps verification independent of the selected step', () => {
    vi.mocked(useRouter).mockReturnValue(createMockRouter({ query: { step: '3' } }))
    vi.mocked(useSWR).mockReturnValue({
      ...createMockSWR(),
      data: { settings: [{ key: SETUP_SIGNAL_KEYS.gsi }] },
    })
    render(<SetupPage />)
    expect(screen.getByRole('status')).toHaveTextContent('1 of 4 verified')
    expect(screen.getByRole('button', { name: /Verified Dota 2/u })).not.toHaveAttribute(
      'aria-current',
    )
    expect(screen.getByRole('button', { current: 'step' })).toHaveAccessibleName(/OBS/u)
    expect(screen.getByTestId('obs-overlay')).toBeInTheDocument()
  })

  it('moves focus to the next step and preserves other query parameters', () => {
    const router = createMockRouter({ query: { type: 'manual' } })
    vi.mocked(useRouter).mockReturnValue(router)
    render(<SetupPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Next: Dota 2' }))
    expect(screen.getByRole('button', { name: /^Dota 2/u })).toHaveFocus()
    expect(router.replace).toHaveBeenCalledWith(
      { pathname: '/dashboard', query: { step: 2, type: 'manual' } },
      undefined,
      { shallow: true },
    )
  })
})
