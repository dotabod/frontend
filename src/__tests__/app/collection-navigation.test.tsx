import type { User } from '@prisma/client'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { cachePolicy } from '@/__tests__/utils/cache-policy'
import { createMockRouter, Navigation } from '@/__tests__/utils/navigation'
import { loadRecipient } from '@/app/(site)/(streamer)/[username]/gift/load-recipient'
import GiftRoute from '@/app/(site)/(streamer)/[username]/gift/page'
import DetailPage from '@/app/(site)/(streamer)/[username]/set/[hero-id]/hero-page'
import { loadHero } from '@/app/(site)/(streamer)/[username]/set/[hero-id]/load-hero'
import SetPage from '@/app/(site)/(streamer)/[username]/set/collection-page'
import { loadCollection } from '@/app/(site)/(streamer)/[username]/set/load-collection'
import prisma from '@/lib/db'

const missing = { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' }
const identity = {
  displayName: 'Streamer',
  image: 'https://cdn.example/streamer.png',
  name: 'streamer',
}
const axe = {
  heroId: 2,
  heroName: 'Axe',
  items: [],
  updatedAt: new Date('2026-08-24T12:00:00.000Z'),
}

const setProps = {
  cards: [],
  displayName: 'Streamer',
  image: null,
  rosterSize: 126,
  tally: [],
  username: 'streamer',
}

const detailProps = {
  displayName: 'Streamer',
  heroId: 2,
  heroImage: null,
  heroName: 'Axe',
  items: [],
  next: { heroId: 3, heroName: 'Bane' },
  position: 2,
  prev: { heroId: 1, heroName: 'Anti-Mage' },
  total: 3,
  updatedIso: '2026-08-24T12:00:00.000Z',
  updatedLabel: 'Aug 24, 2026, 12:00 PM',
  username: 'streamer',
}

const renderDetail = () =>
  render(
    <Navigation pathname='/streamer/set/2'>
      <DetailPage {...detailProps} />
    </Navigation>,
  )

describe('cosmetic collection profile navigation', () => {
  const users: { findFirst: () => Promise<Pick<User, 'displayName' | 'image' | 'name'> | null> } =
    prisma.user

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('loads a hero from the dynamic route parameter', async () => {
    const streamer = { ...identity, cosmeticLoadouts: [axe] }
    vi.spyOn(users, 'findFirst').mockResolvedValue(streamer)

    await expect(loadHero('Streamer', 2)).resolves.toMatchObject({
      heroId: 2,
      heroName: 'Axe',
      image: 'https://cdn.example/streamer.png',
      username: 'streamer',
    })
  })

  it('keeps rarity ordering and hero navigation consistent for incomplete loadouts', async () => {
    const streamer = {
      ...identity,
      cosmeticLoadouts: [
        axe,
        { ...axe, heroId: 3, heroName: 'Bane', items: null },
        {
          ...axe,
          heroId: 1,
          heroName: 'Anti-Mage',
          items: [{ defindex: 1, name: 'Blade', rarity: 'immortal' }],
        },
      ],
    }
    vi.spyOn(users, 'findFirst').mockResolvedValue(streamer)
    await expect(loadCollection('Streamer')).resolves.toMatchObject({
      cards: [
        { bestRarity: 'immortal', heroId: 1, itemCount: 1 },
        { heroId: 2, itemCount: 0, justPlayed: true },
        { heroId: 3, itemCount: 0 },
      ],
      tally: [{ count: 1, rarity: 'immortal' }],
    })
    await expect(loadHero('Streamer', 2)).resolves.toMatchObject({
      next: { heroId: 3 },
      position: 2,
      prev: { heroId: 1 },
      total: 3,
    })
  })

  it('links the collection page to all profile sections', () => {
    render(<SetPage {...setProps} />)

    const profileSections = screen.getByRole('navigation', { name: 'Profile sections' })
    expect(within(profileSections).getByRole('link', { name: 'Overview' })).toHaveAttribute(
      'href',
      '/streamer',
    )
    expect(within(profileSections).getByRole('link', { name: 'Match history' })).toHaveAttribute(
      'href',
      '/streamer/matches',
    )
    expect(
      within(profileSections).getByRole('link', { name: 'Cosmetic collection' }),
    ).toHaveAttribute('href', '/streamer/set')
    expect(within(profileSections).getByRole('link', { name: 'Gift Pro' })).toHaveAttribute(
      'href',
      '/streamer/gift',
    )
  })

  it('marks only cosmetic collection as current on the collection page', () => {
    render(<SetPage {...setProps} />)

    const profileSections = screen.getByRole('navigation', { name: 'Profile sections' })
    expect(within(profileSections).getAllByRole('link', { current: 'page' })).toHaveLength(1)
    expect(
      within(profileSections).getByRole('link', { name: 'Cosmetic collection' }),
    ).toHaveAttribute('aria-current', 'page')
    expect(within(profileSections).getByRole('link', { name: 'Overview' })).not.toHaveAttribute(
      'aria-current',
    )
    expect(
      within(profileSections).getByRole('link', { name: 'Match history' }),
    ).not.toHaveAttribute('aria-current')
    expect(within(profileSections).getByRole('link', { name: 'Gift Pro' })).not.toHaveAttribute(
      'aria-current',
    )
  })

  it('links a hero detail page to all profile sections and collection breadcrumb', () => {
    renderDetail()

    const profileSections = screen.getByRole('navigation', { name: 'Profile sections' })
    expect(within(profileSections).getByRole('link', { name: 'Overview' })).toHaveAttribute(
      'href',
      '/streamer',
    )
    expect(within(profileSections).getByRole('link', { name: 'Match history' })).toHaveAttribute(
      'href',
      '/streamer/matches',
    )
    expect(within(profileSections).getByRole('link', { name: 'Gift Pro' })).toHaveAttribute(
      'href',
      '/streamer/gift',
    )
    expect(screen.getByRole('link', { name: 'Collection' })).toHaveAttribute(
      'href',
      '/streamer/set',
    )
  })

  it('keeps only cosmetic collection current on a hero detail page', () => {
    renderDetail()

    const profileSections = screen.getByRole('navigation', { name: 'Profile sections' })
    expect(within(profileSections).getAllByRole('link', { current: 'page' })).toHaveLength(1)
    expect(
      within(profileSections).getByRole('link', { name: 'Cosmetic collection' }),
    ).toHaveAttribute('aria-current', 'page')
    expect(within(profileSections).getByRole('link', { name: 'Overview' })).not.toHaveAttribute(
      'aria-current',
    )
    expect(
      within(profileSections).getByRole('link', { name: 'Match history' }),
    ).not.toHaveAttribute('aria-current')
    expect(within(profileSections).getByRole('link', { name: 'Gift Pro' })).not.toHaveAttribute(
      'aria-current',
    )
  })

  it('preserves previous and next hero navigation', () => {
    renderDetail()

    expect(screen.getByRole('link', { name: 'Anti-Mage' })).toHaveAttribute(
      'href',
      '/streamer/set/1',
    )
    expect(screen.getByRole('link', { name: 'Bane' })).toHaveAttribute('href', '/streamer/set/3')
  })

  it('navigates with arrow keys outside typing contexts and removes the listener on unmount', () => {
    const push = vi.fn<ReturnType<typeof createMockRouter>['push']>()
    const { unmount } = render(
      <Navigation pathname='/streamer/set/2' router={createMockRouter({ push })}>
        <input aria-label='Test input' />
        <DetailPage {...detailProps} />
      </Navigation>,
    )
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'ArrowRight' })
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    unmount()
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    expect(push).toHaveBeenCalledTimes(2)
    expect(push).toHaveBeenNthCalledWith(1, '/streamer/set/1')
    expect(push).toHaveBeenNthCalledWith(2, '/streamer/set/3')
  })

  it('loads streamer identity on the server for the streamer gift route', async () => {
    vi.spyOn(users, 'findFirst').mockResolvedValue(identity)
    const page = await GiftRoute({
      params: Promise.resolve({ username: 'Streamer' }),
      searchParams: Promise.resolve({}),
    })

    expect(page.props).toStrictEqual({
      canceled: false,
      displayName: 'Streamer',
      image: 'https://cdn.example/streamer.png',
      username: 'streamer',
    })
  })

  it.each([
    [{}, 'public, s-maxage=300, stale-while-revalidate=3600'],
    [{ canceled: 'true' }, 'private, no-store'],
  ])('answers a gift page visit with %j as %s', async (query, policy) => {
    vi.spyOn(users, 'findFirst').mockResolvedValue(identity)
    const visit = async () => {
      await GiftRoute({
        params: Promise.resolve({ username: 'streamer' }),
        searchParams: Promise.resolve(query),
      })
    }

    await expect(cachePolicy(visit)).resolves.toBe(policy)
  })

  it('marks canceled gift checkouts and rejects missing or unsafe usernames', async () => {
    const findFirst = vi.spyOn(users, 'findFirst')
    findFirst.mockResolvedValueOnce({ displayName: null, image: null, name: 'streamer' })
    const page = await GiftRoute({
      params: Promise.resolve({ username: 'streamer' }),
      searchParams: Promise.resolve({ canceled: 'true' }),
    })

    expect(page.props).toStrictEqual({
      canceled: true,
      displayName: 'streamer',
      image: null,
      username: 'streamer',
    })

    findFirst.mockResolvedValueOnce(null)
    await expect(loadRecipient('missing_user')).rejects.toMatchObject(missing)
    await expect(loadRecipient('//attacker.example')).rejects.toMatchObject(missing)
  })
})
