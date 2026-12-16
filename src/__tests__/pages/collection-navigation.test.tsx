import { render, screen, within } from '@testing-library/react'
import type { GetServerSidePropsContext } from 'next'
import { createMocks } from 'node-mocks-http'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'
import { getServerSideProps as getGiftServerSideProps } from '@/pages/[username]/gift'
import SetPage from '@/pages/[username]/set'
import DetailPage, { getServerSideProps } from '@/pages/[username]/set/[hero-id]'

vi.mock('@/components/Homepage/homepage-shell', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

vi.mock('next/router', () => ({
  useRouter: () => ({ push: vi.fn() }),
}))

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

describe('cosmetic collection profile navigation', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.spyOn(prisma.user, 'findFirst').mockResolvedValue(
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SAFETY: The fixture includes every field selected by this route.
      {
        cosmeticLoadouts: [
          {
            heroId: 2,
            heroName: 'Axe',
            items: [],
            updatedAt: new Date('2026-08-24T12:00:00.000Z'),
          },
        ],
        displayName: 'Streamer',
        image: 'https://cdn.example/streamer.png',
        name: 'streamer',
      } as never,
    )
  })

  it('loads a hero from the dynamic route parameter', async () => {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SAFETY: The route handler reads only `params`; omitted request context fields cannot affect this assertion.
    const result = await getServerSideProps({
      params: { 'hero-id': '2', username: 'Streamer' },
    } as never)

    expect(result).toMatchObject({
      props: {
        heroId: 2,
        heroName: 'Axe',
        image: 'https://cdn.example/streamer.png',
        username: 'streamer',
      },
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
    render(<DetailPage {...detailProps} />)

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
    render(<DetailPage {...detailProps} />)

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
    render(<DetailPage {...detailProps} />)

    expect(screen.getByRole('link', { name: 'Anti-Mage' })).toHaveAttribute(
      'href',
      '/streamer/set/1',
    )
    expect(screen.getByRole('link', { name: 'Bane' })).toHaveAttribute('href', '/streamer/set/3')
  })

  it('keeps the shared profile tab rail from scrolling vertically', () => {
    render(<SetPage {...setProps} />)

    expect(screen.getByRole('navigation', { name: 'Profile sections' })).toHaveClass(
      'overflow-y-hidden',
    )
  })

  it('loads streamer identity on the server for the streamer gift route', async () => {
    vi.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce(
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SAFETY: Fixture includes every field selected by the gift page query.
      {
        displayName: 'Streamer',
        image: 'https://cdn.example/streamer.png',
        name: 'streamer',
      } as never,
    )
    const { req, res } = createMocks<
      GetServerSidePropsContext['req'],
      GetServerSidePropsContext['res']
    >()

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
    const findFirst = vi.spyOn(prisma.user, 'findFirst')
    findFirst.mockResolvedValueOnce(
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SAFETY: Fixture includes every field selected by the gift page query.
      {
        displayName: null,
        image: null,
        name: 'streamer',
      } as never,
    )
    const canceledMocks = createMocks<
      GetServerSidePropsContext['req'],
      GetServerSidePropsContext['res']
    >()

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
    const missingMocks = createMocks<
      GetServerSidePropsContext['req'],
      GetServerSidePropsContext['res']
    >()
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
