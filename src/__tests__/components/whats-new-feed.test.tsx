import { fireEvent, render, screen } from '@testing-library/react'
import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime'
import { beforeEach, describe, expect, it } from 'vitest'

import { createMockRouter } from '@/__tests__/utils/mock-factories'
import WhatsNewFeed from '@/components/Dashboard/Features/whats-new-feed'
import { SubscriptionContext } from '@/hooks/use-subscription'
import type { WhatsNewEntry } from '@/lib/whats-new'

const router = createMockRouter({ isReady: false })
const subscription = { isLoading: false, isSubscribed: false, subscription: null }

const entries: WhatsNewEntry[] = [
  {
    category: 'pages',
    deepLink: { path: '/dashboard' },
    description: 'A clearer public profile.',
    id: 'profile-page',
    releaseDate: '2026-08-25',
    title: 'Public profiles',
  },
  {
    category: 'commands',
    command: '!today',
    description: 'Daily hero results in chat.',
    id: 'today-command',
    releaseDate: '2026-08-13',
    title: '!today hero stats',
  },
  {
    category: 'overlay',
    deepLink: { path: '/dashboard/features/overlay' },
    description: 'More reliable overlay text.',
    id: 'overlay-fix',
    releaseDate: '2026-08-13',
    title: 'Overlay text fixes',
  },
]

describe(WhatsNewFeed, () => {
  beforeEach(() => {
    render(
      <RouterContext.Provider value={router}>
        <SubscriptionContext.Provider value={subscription}>
          <WhatsNewFeed entries={entries} readOnly />
        </SubscriptionContext.Provider>
      </RouterContext.Provider>,
    )
  })

  it('starts with every release visible', () => {
    expect(screen.getByText('3 updates')).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(3)
    expect(screen.getByRole('button', { name: 'All updates' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('filters the chronological feed into user-facing groups', () => {
    fireEvent.click(screen.getByRole('button', { name: 'Chat & commands' }))

    expect(screen.getByText('1 update')).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(1)
    expect(screen.getByRole('article', { name: '!today hero stats' })).toBeInTheDocument()
    expect(screen.queryByRole('article', { name: 'Public profiles' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Chat & commands' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('keeps releases grouped by date after filtering', () => {
    fireEvent.click(screen.getByRole('button', { name: 'Stream tools' }))

    expect(screen.getByRole('heading', { name: 'August 13, 2026' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'August 25, 2026' })).not.toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Overlay text fixes' })).toBeInTheDocument()
  })
})
