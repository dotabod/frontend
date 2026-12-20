import { render, screen } from '@testing-library/react'
import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime'
import type { ComponentProps } from 'react'
import { describe, expect, it } from 'vitest'

import { createMockRouter } from '@/__tests__/utils/mock-factories'
import WhatsNewFeatureCard from '@/components/Dashboard/Features/whats-new-feature-card'
import { SubscriptionContext } from '@/hooks/use-subscription'
import type { WhatsNewEntry } from '@/lib/whats-new'

const router = createMockRouter({ isReady: false })
const subscription = { isLoading: false, isSubscribed: false, subscription: null }

const release: WhatsNewEntry = {
  blogSlug: 'hello-world',
  category: 'chat',
  command: '!demo',
  deepLink: { path: '/dashboard/commands', section: 'y' },
  demo: {
    chat: 'Playing Pudge Pog new card unlocked, 3 cosmetics saved → dotabod.com/streamer/set',
    exampleLabel: "See streamer's set page →",
    exampleUrl: 'https://dotabod.com/streamer/set',
  },
  description: 'A demo feature.',
  details: ['First how-it-works paragraph.', 'Second how-it-works paragraph.'],
  id: 'demo',
  releaseDate: '2026-06-10',
  title: 'Demo feature',
}

const entry: WhatsNewEntry = {
  ...release,
  followsNewFeatureMaster: true,
  settingKey: 'cosmeticsAnnounce',
}

const { demo: _demo, ...withoutDemo } = entry

const renderCard = (props: Partial<ComponentProps<typeof WhatsNewFeatureCard>> = {}) => {
  render(
    <RouterContext.Provider value={router}>
      <SubscriptionContext.Provider value={subscription}>
        <WhatsNewFeatureCard entry={entry} master latest {...props} />
      </SubscriptionContext.Provider>
    </RouterContext.Provider>,
  )
}

describe(WhatsNewFeatureCard, () => {
  it('renders a labeled release article with its category and command', () => {
    renderCard()

    expect(screen.getByRole('article', { name: 'Demo feature' })).toBeInTheDocument()
    expect(screen.getByText('Chat')).toBeInTheDocument()
    expect(screen.getByText('!demo')).toBeInTheDocument()
    expect(screen.getByText('Latest release')).toBeInTheDocument()
  })

  it('follows the master setting when the feature has no explicit value', () => {
    renderCard()

    expect(screen.getByRole('switch', { name: 'Use Demo feature' })).toBeChecked()
  })

  it('links to the feature, blog post and live example alongside sample chat', () => {
    renderCard()

    expect(screen.getByRole('link', { name: /Open commands/u })).toHaveAttribute(
      'href',
      '/dashboard/commands#y',
    )
    expect(screen.getByRole('link', { name: /Read announcement/u })).toHaveAttribute(
      'href',
      '/blog/hello-world',
    )
    expect(screen.getByText(/Playing Pudge Pog new card unlocked/u)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /See streamer's set page/u })).toHaveAttribute(
      'href',
      'https://dotabod.com/streamer/set',
    )
  })

  it('includes each release detail inside a disclosure', () => {
    renderCard()

    expect(screen.getByText(/Release details/u, { selector: 'summary' })).toBeInTheDocument()
    expect(screen.getByText('First how-it-works paragraph.')).toBeInTheDocument()
    expect(screen.getByText('Second how-it-works paragraph.')).toBeInTheDocument()
  })

  it.each([
    { feature: withoutDemo, scenario: 'without a separate demo' },
    { feature: entry, scenario: 'instead of a fallback example' },
  ])('shows the live command sample and flags $scenario', ({ feature }) => {
    renderCard({ entry: { ...feature, demoCommand: 'commandNP' } })

    expect(screen.getByText('!np')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'south korea' })).toBeInTheDocument()
    expect(screen.queryByText(/new card unlocked/u)).not.toBeInTheDocument()
  })

  it('omits the toggle when the feature has no setting', () => {
    renderCard({ entry: release, master: false })

    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
    expect(screen.queryByText('Enabled')).not.toBeInTheDocument()
  })

  it('hides the toggle in read-only mode (public changelog) but keeps links', () => {
    renderCard({ readOnly: true })
    expect(screen.getByText('Demo feature')).toBeInTheDocument()
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
    expect(screen.queryByText('Enabled')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Read announcement/u })).toBeInTheDocument()
    expect(screen.getByText('First how-it-works paragraph.')).toBeInTheDocument()
  })

  it('can omit the repeated release date inside a dated group', () => {
    renderCard({ showDate: false })

    expect(screen.queryByText('June 10, 2026')).not.toBeInTheDocument()
  })
})
