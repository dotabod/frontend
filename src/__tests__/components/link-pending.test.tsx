import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { navConfig, navItemToMenuItem } from '@/components/Dashboard/navigation'
import { NavLinks } from '@/components/nav-links'
import { ProfileSectionNav } from '@/components/profile-section-nav'
import { StreamerCard } from '@/components/Streamers/streamer-card'

// Production runs vinext, whose build aliases next/link to this module, so nothing is faked here.
// vinext types its exports differently from Next, which the import() form rejects.
// oxlint-disable-next-line anti-slop/no-module-mocking, vitest/prefer-import-in-mock -- See above.
vi.mock('next/link', async () => await import('vinext/shims/link'))

const indicators = () => [...document.querySelectorAll<HTMLElement>('[data-link-pending]')]

// Stands in for vinext's router, which it looks up on the window, so a navigation lasts until the
// test ends it.
const holdNavigations = () => {
  const finishers: (() => void)[] = []
  const navigate = async () => {
    const held = Promise.withResolvers<boolean>()
    finishers.push(() => {
      held.resolve(true)
    })
    await held.promise
  }
  Reflect.set(window, Symbol.for('vinext.navigationRuntime'), {
    bootstrap: { routeManifest: null },
    functions: { navigate },
  })
  return {
    finish: async () => {
      await act(async () => {
        for (const finish of finishers) {
          finish()
        }
        await Promise.resolve()
      })
    },
  }
}

const dashboardLabel = () => {
  const item = navItemToMenuItem(navConfig.primary[1])
  return <ul>{'label' in item ? <li>{item.label}</li> : null}</ul>
}

const streamer = {
  displayName: 'Arteezy',
  followers: null,
  image: null,
  isLive: false,
  lastMatchLabel: null,
  mmr: 0,
  name: 'arteezy',
  standing: null,
  tier: 'unranked' as const,
}

describe('pending feedback on links', () => {
  let navigation = holdNavigations()

  beforeEach(() => {
    navigation = holdNavigations()
  })

  it.each([
    ['site header', () => <NavLinks />, 'Blog'],
    ['dashboard menu', dashboardLabel, 'Overview'],
    [
      'profile tabs',
      () => <ProfileSectionNav current='overview' username='arteezy' />,
      'Match history',
    ],
    ['streamer card', () => <StreamerCard streamer={streamer} />, 'Arteezy'],
  ])('shows in the %s only while the clicked page loads', async (_name, view, label) => {
    render(view())
    expect(indicators()).toHaveLength(0)
    const link = screen.getByRole('link', { name: label })

    fireEvent.click(link)

    await waitFor(() => {
      expect(indicators()).toHaveLength(1)
    })
    expect(link).toContainElement(indicators()[0])
    // Screen readers hear the new page, not the bar, so the link keeps its name.
    expect(indicators()[0]).toHaveAttribute('aria-hidden', 'true')
    expect(link).toHaveAccessibleName(label)

    await navigation.finish()

    expect(indicators()).toHaveLength(0)
  })
})
