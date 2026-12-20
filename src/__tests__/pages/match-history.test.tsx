import type { matches, User } from '@prisma/client'
import { render, screen, within } from '@testing-library/react'
import type { GetServerSidePropsContext } from 'next'
import { createMocks } from 'node-mocks-http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'
import MatchHistoryPage, { getServerSideProps } from '@/pages/[username]/matches'

const homepage = await import('@/components/Homepage/homepage-shell')

const loadHistory = async (query: GetServerSidePropsContext['query']) => {
  const { req, res } = createMocks<
    GetServerSidePropsContext['req'],
    GetServerSidePropsContext['res']
  >()
  return await getServerSideProps({
    params: { username: 'Streamer' },
    query,
    req,
    res,
    resolvedUrl: '/Streamer/matches',
  })
}

const baseProps = {
  displayName: 'Streamer',
  heroPerformance: [
    {
      heroImage: 'https://cdn.example/axe.png',
      heroKey: 'npc_dota_hero_axe',
      heroName: 'Axe',
      losses: 2,
      matches: 6,
      winRate: 67,
      wins: 4,
    },
  ],
  image: null,
  matches: [
    {
      createdAt: '2026-08-24T18:30:00.000Z',
      dateLabel: 'Aug 24, 2026',
      heroImage: 'https://cdn.example/axe.png',
      heroName: 'Axe',
      isDoubleDown: false,
      kda: { assists: 12, deaths: 3, kills: 8 },
      matchId: '8964010929',
      queueLabel: 'Ranked',
      score: '64–33',
      won: true,
    },
  ],
  nextCursor: null,
  oldestTrackedLabel: 'Aug 21, 2026',
  period: 'all' as const,
  summary: { heroesPlayed: 2, losses: 4, matches: 10, winRate: 60, wins: 6 },
  username: 'streamer',
  view: 'matches' as const,
}

const databaseMatch = function databaseMatch(index: number) {
  return {
    created_at: new Date(Date.UTC(2026, 7, 25 - index, 12)),
    dire_score: 33,
    game_mode: 22,
    hero_name: 'npc_dota_hero_axe',
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    is_doubledown: false,
    is_party: false,
    kda: { assists: 12, deaths: 3, kills: 8 },
    lobby_type: 7,
    matchId: String(8_964_010_929n - BigInt(index)),
    myTeam: 'radiant',
    radiant_score: 64,
    won: true,
  }
}

describe('public match history page', () => {
  const users: {
    findFirst: () => Promise<Pick<User, 'displayName' | 'id' | 'image' | 'name'> | null>
  } = prisma.user
  const history: {
    findFirst: () => Promise<Pick<matches, 'created_at'> | null>
    findMany: () => Promise<Partial<matches>[]>
  } = prisma.matches

  beforeEach(() => {
    vi.spyOn(homepage, 'default').mockImplementation(({ children }) => <main>{children}</main>)
    const groups = [{ _count: { _all: 21 }, hero_name: 'npc_dota_hero_axe', won: true }]
    vi.mocked(vi.spyOn(prisma.matches, 'groupBy'), { deep: true, partial: true }).mockResolvedValue(
      groups,
    )
    vi.spyOn(history, 'findFirst').mockResolvedValue({
      created_at: new Date('2026-08-05T12:00:00.000Z'),
    })
    vi.spyOn(users, 'findFirst').mockResolvedValue({
      displayName: 'Streamer',
      id: 'user-1',
      image: null,
      name: 'streamer',
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('bounds the initial match query and exposes only the first page', async () => {
    const findMany = vi
      .spyOn(history, 'findMany')
      .mockResolvedValue(Array.from({ length: 21 }, (_, index) => databaseMatch(index)))

    const result = await loadHistory({})

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        take: 21,
      }),
    )
    if (!('props' in result)) {
      throw new Error('Expected match-history props')
    }
    const props = await result.props
    expect(props.matches).toHaveLength(20)
    expect(props.matches.map((match) => match.matchId)).toStrictEqual(
      Array.from({ length: 20 }, (_, index) => databaseMatch(index).matchId),
    )
    expect(props.nextCursor).toBeTypeOf('string')
  })

  it('links to the next cursor page while preserving the selected period', () => {
    render(<MatchHistoryPage {...baseProps} nextCursor='next-page' period='30d' />)

    expect(screen.getByRole('link', { name: 'View older matches' })).toHaveAttribute(
      'href',
      '/streamer/matches?cursor=next-page&period=30d',
    )
  })

  it('does not load a page of match rows for the hero win-rate view', async () => {
    const findMany = vi.spyOn(history, 'findMany').mockResolvedValue([])

    const result = await loadHistory({ view: 'heroes' })

    expect(findMany).not.toHaveBeenCalled()
    expect(result).toMatchObject({ props: { matches: [], nextCursor: null, view: 'heroes' } })
  })

  it('renders a concise record summary and removes implementation copy', () => {
    render(<MatchHistoryPage {...baseProps} />)

    expect(screen.getByRole('heading', { name: 'Match history' })).toBeInTheDocument()
    expect(screen.queryByText(/Results include matches/iu)).not.toBeInTheDocument()
    expect(screen.getByTestId('match-history-page')).toHaveClass('font-sans')
  })

  it('reports wins, losses, win rate, match and hero counts', () => {
    render(<MatchHistoryPage {...baseProps} />)
    const record = screen.getByRole('region', { name: 'Match record' })
    expect(within(record).getByText('6 wins')).toBeInTheDocument()
    expect(within(record).getByText('4 losses')).toBeInTheDocument()
    expect(within(record).getByText('60% win rate')).toBeInTheDocument()
    expect(within(record).getByText('10 matches')).toBeInTheDocument()
    expect(within(record).getByText('2 heroes')).toBeInTheDocument()
  })

  it('shows the match table in the default view', () => {
    render(<MatchHistoryPage {...baseProps} />)

    expect(screen.getByRole('heading', { name: 'Matches' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Hero win rates' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Hero records' })).not.toBeInTheDocument()
  })

  it('shows match details and a link to OpenDota', () => {
    render(<MatchHistoryPage {...baseProps} />)

    expect(screen.getAllByText('KDA')).not.toHaveLength(0)
    expect(screen.getAllByText('Score')).not.toHaveLength(0)
    expect(
      within(screen.getByRole('table', { name: 'Recent matches' })).getByText('Axe'),
    ).toBeInTheDocument()
    expect(screen.getByText('8 / 3 / 12')).toBeInTheDocument()
    const link = screen.getByRole('link', { name: /8964010929/iu })
    expect([link.getAttribute('href'), link.textContent]).toStrictEqual([
      'https://www.opendota.com/matches/8964010929',
      'OpenDota#8964010929',
    ])
  })

  it('switches to hero win rates while preserving the period filter', () => {
    render(<MatchHistoryPage {...baseProps} period='30d' view='heroes' />)

    const viewNavigation = screen.getByRole('navigation', { name: 'Match history view' })
    expect(within(viewNavigation).getByRole('link', { name: 'Hero win rates' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(within(viewNavigation).getByRole('link', { name: 'Matches' })).toHaveAttribute(
      'href',
      '/streamer/matches?period=30d',
    )
    expect(screen.getByRole('link', { name: '7 days' })).toHaveAttribute(
      'href',
      '/streamer/matches?period=7d&view=heroes',
    )
  })

  it('shows the hero table instead of match rows in the hero view', () => {
    render(<MatchHistoryPage {...baseProps} period='30d' view='heroes' />)
    expect(screen.getByRole('heading', { name: 'Hero win rates' })).toBeInTheDocument()
    expect(
      within(screen.getByRole('table', { name: 'Hero win rates' })).getByText('67%'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('table', { name: 'Recent matches' })).not.toBeInTheDocument()
  })

  it('marks matches as the current default view', () => {
    render(<MatchHistoryPage {...baseProps} />)

    const viewNavigation = screen.getByRole('navigation', { name: 'Match history view' })
    expect(within(viewNavigation).getByRole('link', { name: 'Matches' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(within(viewNavigation).getByRole('link', { name: 'Hero win rates' })).toHaveAttribute(
      'href',
      '/streamer/matches?view=heroes',
    )
  })

  it('explains when tracked matches have no hero data', () => {
    render(
      <MatchHistoryPage
        {...baseProps}
        heroPerformance={[]}
        summary={{ heroesPlayed: 0, losses: 0, matches: 1, winRate: 100, wins: 1 }}
        view='heroes'
      />,
    )

    expect(screen.getByRole('heading', { name: 'Hero win rates' })).toBeInTheDocument()
    expect(screen.getByText('No hero data in this period')).toBeInTheDocument()
  })

  it('renders one accessible row for each match', () => {
    const secondMatch = {
      ...baseProps.matches[0],
      createdAt: '2026-08-23T18:30:00.000Z',
      dateLabel: 'Aug 23, 2026',
      heroName: 'Pudge',
      matchId: '8964010928',
      won: false,
    }

    render(<MatchHistoryPage {...baseProps} matches={[baseProps.matches[0], secondMatch]} />)

    const matchTable = screen.getByRole('table', { name: 'Recent matches' })
    expect(within(matchTable).getAllByRole('row')).toHaveLength(3)
  })

  it('teaches the empty state without hiding the period controls', () => {
    render(
      <MatchHistoryPage
        {...baseProps}
        heroPerformance={[]}
        matches={[]}
        period='7d'
        summary={{ heroesPlayed: 0, losses: 0, matches: 0, winRate: 0, wins: 0 }}
      />,
    )

    expect(screen.getByRole('link', { name: '7 days' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByText('No matches in this period')).toBeInTheDocument()
  })

  it('shows the most recently created match first', () => {
    const olderMatch = {
      ...baseProps.matches[0],
      createdAt: '2026-08-23T18:30:00.000Z',
      dateLabel: 'Aug 23, 2026',
      matchId: '8964010928',
      won: false,
    }
    const newerMatch = {
      ...baseProps.matches[0],
      createdAt: '2026-08-25T18:30:00.000Z',
      dateLabel: 'Aug 25, 2026',
      matchId: '8964010930',
    }

    render(<MatchHistoryPage {...baseProps} matches={[olderMatch, newerMatch]} />)

    expect(
      screen.getAllByRole('link', { name: /Open match/u }).map((link) => link.getAttribute('href')),
    ).toStrictEqual([
      'https://www.opendota.com/matches/8964010930',
      'https://www.opendota.com/matches/8964010928',
    ])
  })

  it('links match history to all streamer profile sections', () => {
    render(<MatchHistoryPage {...baseProps} />)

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

  it('marks only match history as the current profile section', () => {
    render(<MatchHistoryPage {...baseProps} />)

    const profileSections = screen.getByRole('navigation', { name: 'Profile sections' })
    expect(within(profileSections).getAllByRole('link', { current: 'page' })).toHaveLength(1)
    expect(within(profileSections).getByRole('link', { name: 'Match history' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(within(profileSections).getByRole('link', { name: 'Overview' })).not.toHaveAttribute(
      'aria-current',
    )
    expect(
      within(profileSections).getByRole('link', { name: 'Cosmetic collection' }),
    ).not.toHaveAttribute('aria-current')
    expect(within(profileSections).getByRole('link', { name: 'Gift Pro' })).not.toHaveAttribute(
      'aria-current',
    )
  })

  it('keeps the profile tab rail from scrolling vertically', () => {
    render(<MatchHistoryPage {...baseProps} />)

    expect(screen.getByRole('navigation', { name: 'Profile sections' })).toHaveClass(
      'overflow-y-hidden',
    )
  })
})
