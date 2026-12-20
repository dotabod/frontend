import type { User } from '@prisma/client'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { GetServerSidePropsContext } from 'next'
import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime'
import { createMocks } from 'node-mocks-http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createMockRouter } from '@/__tests__/utils/mock-factories'
import prisma from '@/lib/db'
import { getServerSideProps as getGiftServerSideProps } from '@/pages/[username]/gift'
import SetPage, { getServerSideProps as getCollection } from '@/pages/[username]/set'
import DetailPage, { getServerSideProps } from '@/pages/[username]/set/[hero-id]'

const homepage = await import('@/components/Homepage/homepage-shell')

const createPageMocks = createMocks<
  GetServerSidePropsContext['req'],
  GetServerSidePropsContext['res']
>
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

const renderDetail = () => {
  const router = createMockRouter()
  return render(
    <RouterContext.Provider value={router}>
      <DetailPage {...detailProps} />
    </RouterContext.Provider>,
  )
}

describe('cosmetic collection profile navigation', () => {
  const users: { findFirst: () => Promise<Pick<User, 'displayName' | 'image' | 'name'> | null> } =
    prisma.user

  beforeEach(() => {
    vi.spyOn(homepage, 'default').mockImplementation(({ children }) => <main>{children}</main>)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('loads a hero from the dynamic route parameter', async () => {
    const streamer = { ...identity, cosmeticLoadouts: [axe] }
    vi.spyOn(users, 'findFirst').mockResolvedValue(streamer)
    const { req, res } = createPageMocks()
    const result = await getServerSideProps({
      params: { 'hero-id': '2', username: 'Streamer' },
      query: {},
      req,
      res,
      resolvedUrl: '/Streamer/set/2',
    })

    expect(result).toMatchObject({
      props: {
        heroId: 2,
        heroName: 'Axe',
        image: 'https://cdn.example/streamer.png',
        username: 'streamer',
      },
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
    const { req, res } = createPageMocks()
    const context = {
      params: { 'hero-id': '2', username: 'Streamer' },
      query: {},
      req,
      res,
      resolvedUrl: '/Streamer/set',
    }
    const collection = await getCollection(context)
    expect(collection).toMatchObject({
      props: {
        cards: [
          { bestRarity: 'immortal', heroId: 1, itemCount: 1 },
          { heroId: 2, itemCount: 0, justPlayed: true },
          { heroId: 3, itemCount: 0 },
        ],
        tally: [{ count: 1, rarity: 'immortal' }],
      },
    })
    const detail = await getServerSideProps(context)
    expect(detail).toMatchObject({
      props: { next: { heroId: 3 }, position: 2, prev: { heroId: 1 }, total: 3 },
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
    const router = createMockRouter()
    const { unmount } = render(
      <RouterContext.Provider value={router}>
        <input aria-label='Test input' />
        <DetailPage {...detailProps} />
      </RouterContext.Provider>,
    )
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'ArrowRight' })
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    unmount()
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    expect(router.push).toHaveBeenCalledTimes(2)
    expect(router.push).toHaveBeenNthCalledWith(1, '/streamer/set/1')
    expect(router.push).toHaveBeenNthCalledWith(2, '/streamer/set/3')
  })

  it('keeps the shared profile tab rail from scrolling vertically', () => {
    render(<SetPage {...setProps} />)

    expect(screen.getByRole('navigation', { name: 'Profile sections' })).toHaveClass(
      'overflow-y-hidden',
    )
  })

  it('loads streamer identity on the server for the streamer gift route', async () => {
    vi.spyOn(users, 'findFirst').mockResolvedValueOnce(identity)
    const { req, res } = createPageMocks()

    const result = await getGiftServerSideProps({
      params: { username: 'Streamer' },
      query: {},
      req,
      res,
      resolvedUrl: '/Streamer/gift',
    })

    expect(result).toStrictEqual({
      props: {
        canceled: false,
        displayName: 'Streamer',
        image: 'https://cdn.example/streamer.png',
        username: 'streamer',
      },
    })
    expect(res.getHeader('Cache-Control')).toBe('public, s-maxage=300, stale-while-revalidate=3600')
  })

  it('disables caching on canceled gift checkouts and rejects missing or unsafe usernames', async () => {
    const findFirst = vi.spyOn(users, 'findFirst')
    findFirst.mockResolvedValueOnce({
      displayName: null,
      image: null,
      name: 'streamer',
    })
    const canceledMocks = createPageMocks()

    const canceledResult = await getGiftServerSideProps({
      params: { username: 'streamer' },
      query: { canceled: 'true' },
      req: canceledMocks.req,
      res: canceledMocks.res,
      resolvedUrl: '/streamer/gift?canceled=true',
    })

    expect(canceledResult).toStrictEqual({
      props: {
        canceled: true,
        displayName: 'streamer',
        image: null,
        username: 'streamer',
      },
    })
    expect(canceledMocks.res.getHeader('Cache-Control')).toBe('private, no-store')

    findFirst.mockResolvedValueOnce(null)
    const missingMocks = createPageMocks()
    await expect(
      getGiftServerSideProps({
        params: { username: 'missing_user' },
        query: {},
        req: missingMocks.req,
        res: missingMocks.res,
        resolvedUrl: '/missing_user/gift',
      }),
    ).resolves.toStrictEqual({ notFound: true })

    await expect(
      getGiftServerSideProps({
        params: { username: '//attacker.example' },
        query: {},
        req: missingMocks.req,
        res: missingMocks.res,
        resolvedUrl: '//attacker.example/gift',
      }),
    ).resolves.toStrictEqual({ notFound: true })
  })
})
