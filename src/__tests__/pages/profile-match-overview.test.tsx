import type { matches, User } from '@prisma/client'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { GetServerSidePropsContext } from 'next'
import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime'
import { createMocks } from 'node-mocks-http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createMockRouter } from '@/__tests__/utils/mock-factories'
import prisma from '@/lib/db'
import type { WinLossTransport } from '@/lib/hooks/use-win-loss'
import ProfilePage, { getServerSideProps } from '@/pages/[username]'

const winLoss = await import('@/lib/hooks/use-win-loss')
const homepage = await import('@/components/Homepage/homepage-shell')
const subscriptionLookup = await import('@/lib/server/get-subscription')
const overview = await import('@/components/profile-match-overview')
const commandCards = await import('@/components/Dashboard/Features/commands-card')

const createPageContext = (username = 'Streamer') => {
  const { req, res } = createMocks<
    GetServerSidePropsContext['req'],
    GetServerSidePropsContext['res']
  >()
  return { params: { username }, query: {}, req, res, resolvedUrl: `/${username}` }
}

// Exercise the real win/loss hook and its event subscriptions without opening a connection.
const createProfileSocket = () => {
  const listeners = new Map<string, Parameters<WinLossTransport['on']>[1]>()
  const disconnect = vi.fn<WinLossTransport['disconnect']>()
  const socket: WinLossTransport = {
    connected: true,
    disconnect,
    emit: (_event, _options, acknowledge) => {
      acknowledge({ records: [{ lose: 3, type: 'R', win: 8 }], statsDays: 14, statsDaysTotal: 30 })
    },
    off: (event, listener) => {
      if (listeners.get(event) === listener) {
        listeners.delete(event)
      }
    },
    on: (event, listener) => {
      listeners.set(event, listener)
    },
  }
  const openSocket = vi.fn<() => WinLossTransport>(() => socket)
  const { useWinLoss } = winLoss
  const useProfileWinLoss: typeof useWinLoss = (options) => useWinLoss({ ...options, openSocket })
  vi.spyOn(winLoss, 'useWinLoss').mockImplementation(useProfileWinLoss)
  return { disconnect, listeners, openSocket }
}

const heroPerformance = [
  {
    heroImage: 'https://cdn.example/axe.png',
    heroKey: 'npc_dota_hero_axe',
    heroName: 'Axe',
    losses: 2,
    matches: 7,
    winRate: 71,
    wins: 5,
  },
  {
    heroImage: null,
    heroKey: 'npc_dota_hero_antimage',
    heroName: 'Anti-Mage',
    losses: 2,
    matches: 6,
    winRate: 67,
    wins: 4,
  },
  {
    heroImage: null,
    heroKey: 'npc_dota_hero_bane',
    heroName: 'Bane',
    losses: 2,
    matches: 5,
    winRate: 60,
    wins: 3,
  },
  {
    heroImage: null,
    heroKey: 'npc_dota_hero_bloodseeker',
    heroName: 'Bloodseeker',
    losses: 2,
    matches: 4,
    winRate: 50,
    wins: 2,
  },
  {
    heroImage: null,
    heroKey: 'npc_dota_hero_crystal_maiden',
    heroName: 'Crystal Maiden',
    losses: 2,
    matches: 3,
    winRate: 33,
    wins: 1,
  },
  {
    heroImage: null,
    heroKey: 'npc_dota_hero_drow_ranger',
    heroName: 'Drow Ranger',
    losses: 2,
    matches: 2,
    winRate: 0,
    wins: 0,
  },
]

const recentMatches = [
  {
    createdAt: '2026-08-23T12:00:00.000Z',
    dateLabel: 'Aug 23, 2026',
    heroImage: null,
    heroName: 'Anti-Mage',
    isDoubleDown: false,
    kda: { assists: 9, deaths: 6, kills: 4 },
    matchId: '8964010928',
    queueLabel: 'Turbo · Party',
    score: '29–41',
    won: false,
  },
  {
    createdAt: '2026-08-24T18:30:00.000Z',
    dateLabel: 'Aug 24, 2026',
    heroImage: 'https://cdn.example/axe.png',
    heroName: 'Axe',
    isDoubleDown: true,
    kda: { assists: 12, deaths: 3, kills: 8 },
    matchId: '8964010929',
    queueLabel: 'Ranked',
    score: '64–33',
    won: true,
  },
]

const baseProps = {
  collection: null,
  heroPerformance,
  recentMatches,
  subscriptionInfo: {
    inGracePeriod: false,
    isGracePeriodPro: false,
    isLifetime: false,
    isPro: false,
  },
  userData: {
    createdAt: '2025-01-01T00:00:00.000Z',
    displayName: 'Streamer',
    image: null,
    mmr: 5000,
    name: 'streamer',
    settings: [],
    stream_online: false,
    twitchId: 'channel-1',
  },
  username: 'streamer',
}

describe('public profile match overview', () => {
  const users: {
    findFirst: () => Promise<Pick<
      User,
      'displayName' | 'id' | 'image' | 'name' | 'mmr' | 'stream_online' | 'createdAt'
    > | null>
  } = prisma.user
  const history: {
    findMany: () => Promise<Partial<matches>[]>
  } = prisma.matches

  beforeEach(() => {
    vi.spyOn(homepage, 'default').mockImplementation(({ children }) => <main>{children}</main>)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each(['[username]', '[UserName]'])(
    'redirects the literal %s placeholder before caching or looking up a profile',
    async (username) => {
      const context = createPageContext(username)
      const findFirst = vi.spyOn(users, 'findFirst').mockResolvedValue(null)
      await expect(getServerSideProps(context)).resolves.toStrictEqual({
        redirect: { destination: '/login', permanent: false },
      })
      expect(context.res.getHeader('Cache-Control')).toBeUndefined()
      expect(findFirst).not.toHaveBeenCalled()
    },
  )

  it('distinguishes missing profiles from temporary lookup failures', async () => {
    const context = createPageContext()
    const findFirst = vi.spyOn(users, 'findFirst')
    findFirst.mockResolvedValueOnce(null)
    await expect(getServerSideProps(context)).resolves.toStrictEqual({ notFound: true })

    findFirst.mockRejectedValueOnce(new Error('Database unavailable'))
    await expect(getServerSideProps(context)).rejects.toThrow('Database unavailable')
    expect(context.res.getHeader('Cache-Control')).toBe('private, no-store')
  })

  it('loads all-time hero performance and the five latest resolved matches', async () => {
    const streamer = {
      Account: { providerAccountId: 'channel-1' },
      cosmeticLoadouts: [],
      createdAt: new Date('2025-01-01T00:00:00.000Z'),
      displayName: 'Streamer',
      id: 'user-1',
      image: null,
      mmr: 5000,
      name: 'streamer',
      settings: [],
      stream_online: false,
    }
    vi.spyOn(users, 'findFirst').mockResolvedValue(streamer)
    vi.spyOn(subscriptionLookup, 'getSubscription').mockResolvedValue(null)
    const groups = [
      { _count: { _all: 3 }, hero_name: 'npc_dota_hero_axe', won: true },
      { _count: { _all: 1 }, hero_name: 'npc_dota_hero_axe', won: false },
    ]
    vi.mocked(vi.spyOn(prisma.matches, 'groupBy'), { deep: true, partial: true }).mockResolvedValue(
      groups,
    )
    vi.spyOn(history, 'findMany').mockResolvedValue([
      {
        created_at: new Date('2026-08-24T18:30:00.000Z'),
        dire_score: 33,
        game_mode: 22,
        hero_name: 'npc_dota_hero_axe',
        is_doubledown: true,
        is_party: false,
        kda: { assists: 12, deaths: 3, kills: 8 },
        lobby_type: 7,
        matchId: '8964010929',
        myTeam: 'radiant',
        radiant_score: 64,
        won: true,
      },
    ])

    const result = await getServerSideProps(createPageContext())

    expect(result).toMatchObject({
      props: {
        heroPerformance: [
          {
            heroKey: 'npc_dota_hero_axe',
            heroName: 'Axe',
            losses: 1,
            matches: 4,
            winRate: 75,
            wins: 3,
          },
        ],
        recentMatches: [
          {
            createdAt: '2026-08-24T18:30:00.000Z',
            dateLabel: 'Aug 24, 2026',
            heroName: 'Axe',
            isDoubleDown: true,
            kda: { assists: 12, deaths: 3, kills: 8 },
            matchId: '8964010929',
            queueLabel: 'Ranked',
            score: '64–33',
            won: true,
          },
        ],
        userData: { twitchId: 'channel-1' },
      },
    })
  })

  it('shows the configured WL window and updates the counter after a match', () => {
    const { disconnect, listeners, openSocket } = createProfileSocket()
    const { unmount } = render(
      <ProfilePage {...baseProps} userData={{ ...baseProps.userData, stream_online: true }} />,
    )

    expect(screen.getByLabelText('Win/loss record')).toHaveTextContent('WL8 W - 3 L14 of 30 days')

    act(() => {
      listeners.get('update-wl')?.([{ lose: 3, type: 'R', win: 9 }], 14, 30)
    })

    expect(screen.getByLabelText('Win/loss record')).toHaveTextContent('WL9 W - 3 L14 of 30 days')
    unmount()
    expect(listeners.size).toBe(0)
    expect(openSocket).toHaveBeenCalledOnce()
    expect(disconnect).toHaveBeenCalledOnce()
  })

  it('does not show a redundant connection indicator for online streamers', () => {
    createProfileSocket()
    render(<ProfilePage {...baseProps} userData={{ ...baseProps.userData, stream_online: true }} />)

    expect(screen.getByLabelText('Win/loss record')).toBeInTheDocument()
    expect(screen.queryByTitle('Updates as matches finish')).not.toBeInTheDocument()
    expect(screen.queryByText('Updates as matches finish')).not.toBeInTheDocument()
  })

  it('hides live WL stats when the streamer is offline', () => {
    render(<ProfilePage {...baseProps} />)

    expect(screen.getByText('Offline')).toBeInTheDocument()
    expect(screen.queryByLabelText('Win/loss record')).not.toBeInTheDocument()
    expect(screen.queryByTitle('Updates as matches finish')).not.toBeInTheDocument()
  })

  it('summarizes the most played heroes and links to all hero win rates', () => {
    render(<ProfilePage {...baseProps} />)

    expect(screen.getByRole('heading', { name: 'Most played heroes' })).toBeInTheDocument()
    expect(screen.getByText('All time')).toBeInTheDocument()

    expect(screen.getByRole('link', { name: 'View all hero win rates' })).toHaveAttribute(
      'href',
      '/streamer/matches?view=heroes',
    )
  })

  it('limits the hero table to five results and shows the record and win rate', () => {
    render(<ProfilePage {...baseProps} />)
    const heroTable = screen.getByRole('table', { name: 'Most played heroes' })
    expect(within(heroTable).getByText('Axe')).toBeInTheDocument()
    expect(within(heroTable).getByText('7')).toBeInTheDocument()
    expect(within(heroTable).getByText('5W / 2L')).toBeInTheDocument()
    expect(within(heroTable).getByText('71%')).toBeInTheDocument()
    expect(within(heroTable).queryByText('Drow Ranger')).not.toBeInTheDocument()
  })

  it('shows the newest matches first with their result and recorded details', () => {
    render(<ProfilePage {...baseProps} />)

    expect(screen.getByRole('heading', { name: 'Latest matches' })).toBeInTheDocument()
    const matchTable = screen.getByRole('table', { name: 'Latest matches' })
    const rows = within(matchTable).getAllByRole('row')
    expect(within(rows[1]).getByText('Axe')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Win')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Ranked · Double down')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Aug 24, 2026')).toBeInTheDocument()
  })

  it('includes KDA, score, OpenDota and full history links', () => {
    render(<ProfilePage {...baseProps} />)
    const table = screen.getByRole('table', { name: 'Latest matches' })
    const rows = within(table).getAllByRole('row')
    expect(within(rows[1]).getByText('8 / 3 / 12')).toBeInTheDocument()
    expect(within(rows[1]).getByText('64–33')).toBeInTheDocument()
    expect(
      within(rows[1]).getByRole('link', { name: 'Open match 8964010929 on OpenDota' }),
    ).toHaveAttribute('href', 'https://www.opendota.com/matches/8964010929')

    expect(screen.getByRole('link', { name: 'View all matches' })).toHaveAttribute(
      'href',
      '/streamer/matches',
    )
  })

  it('filters the streamer’s commands without rerendering the match overview', () => {
    const matchOverview = vi.spyOn(overview, 'ProfileMatchOverview')
    const router = createMockRouter({ query: { username: 'streamer' } })
    render(
      <RouterContext.Provider value={router}>
        <ProfilePage
          {...baseProps}
          userData={{ ...baseProps.userData, settings: [{ key: 'commandAPM', value: false }] }}
        />
      </RouterContext.Provider>,
    )
    const input = screen.getByLabelText('Search commands')
    fireEvent.change(input, { target: { value: '!apm' } })
    expect(screen.getByText('APM')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Enabled' }))
    expect(
      screen.getByText('Streamer has no enabled commands matching your search.'),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Disabled' }))
    expect(screen.getByText('APM')).toBeInTheDocument()
    expect(matchOverview).toHaveBeenCalledOnce()
  })

  it('reuses open command cards that still match while typing', () => {
    const renderCard = vi.spyOn(commandCards, 'default')
    render(<ProfilePage {...baseProps} />)
    const disclosure = screen.getByText('APM').closest('button')
    if (!disclosure) {
      throw new Error('Missing APM command')
    }
    expect(renderCard.mock.calls.length).toBeGreaterThan(0)
    fireEvent.click(disclosure)
    expect(disclosure).toHaveAttribute('aria-expanded', 'true')
    renderCard.mockClear()
    const input = screen.getByLabelText('Search commands')
    fireEvent.change(input, { target: { value: '!ap' } })
    fireEvent.change(input, { target: { value: '!apm' } })
    expect(disclosure).toBeInTheDocument()
    expect(disclosure).toHaveAttribute('aria-expanded', 'true')
    expect(renderCard).not.toHaveBeenCalled()
  })

  it('falls back when the avatar fails and accepts a later profile image', () => {
    const { rerender } = render(
      <ProfilePage
        {...baseProps}
        userData={{ ...baseProps.userData, image: 'https://cdn.example/missing.png' }}
      />,
    )
    const avatar = screen.getByAltText('Profile')
    fireEvent.error(avatar)
    expect(avatar).toHaveAttribute('src', '/images/hero/default.png')
    rerender(
      <ProfilePage
        {...baseProps}
        userData={{ ...baseProps.userData, image: 'https://cdn.example/updated.png' }}
      />,
    )
    expect(avatar).toHaveAttribute('src', 'https://cdn.example/updated.png')
  })

  it('only rerenders the selected card when opening and closing a popular command', () => {
    const renderCard = vi.spyOn(commandCards, 'default')
    render(<ProfilePage {...baseProps} />)
    const popular = screen.getByRole('region', { name: 'Popular commands' })
    const disclosure = screen.getByText('MMR').closest('button')
    if (!disclosure) {
      throw new Error('Missing MMR command')
    }
    renderCard.mockClear()
    fireEvent.click(within(popular).getByRole('button', { name: /!mmr/u }))
    expect(disclosure).toHaveAttribute('aria-expanded', 'true')
    expect(renderCard).toHaveBeenCalledOnce()
    renderCard.mockClear()
    fireEvent.click(disclosure)
    expect(disclosure).toHaveAttribute('aria-expanded', 'false')
    expect(renderCard).toHaveBeenCalledOnce()
  })

  it('keeps both overview destinations discoverable before matches have been recorded', () => {
    render(<ProfilePage {...baseProps} heroPerformance={[]} recentMatches={[]} />)

    expect(screen.getByText('No recorded hero results yet')).toBeInTheDocument()
    expect(screen.getByText('No recorded matches yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View all hero win rates' })).toHaveAttribute(
      'href',
      '/streamer/matches?view=heroes',
    )
    expect(screen.getByRole('link', { name: 'View all matches' })).toHaveAttribute(
      'href',
      '/streamer/matches',
    )
  })

  it('connects the overview to this streamer’s history, collection and gift page', () => {
    render(<ProfilePage {...baseProps} />)
    const sections = within(screen.getByRole('navigation', { name: 'Profile sections' }))
    expect(sections.getAllByRole('link', { current: 'page' })).toHaveLength(1)
    expect(sections.getByRole('link', { current: 'page' })).toHaveAccessibleName('Overview')
    expect(
      sections.getAllByRole('link').map((link) => ({
        href: link.getAttribute('href'),
        label: link.textContent?.trim(),
      })),
    ).toStrictEqual([
      { href: '/streamer', label: 'Overview' },
      { href: '/streamer/matches', label: 'Match history' },
      { href: '/streamer/set', label: 'Cosmetic collection' },
      { href: '/streamer/gift', label: 'Gift Pro' },
    ])
  })

  it('keeps profile navigation on Dotabod when a supplied username resembles a protocol-relative URL', () => {
    const unsafeUsername = '//attacker.example'
    const { rerender } = render(
      <ProfilePage
        {...baseProps}
        username={unsafeUsername}
        collection={{ cards: [], count: 1, tally: [] }}
      />,
    )

    expect(
      screen.getByRole('link', { name: '1 heroes collected, open collection' }),
    ).toHaveAttribute('href', '/streamers')

    rerender(<ProfilePage {...baseProps} username={unsafeUsername} collection={null} />)

    expect(
      screen.getByRole('link', { name: '0 heroes collected, learn how the collection works' }),
    ).toHaveAttribute('href', '/streamers')
    expect(screen.getByRole('link', { name: 'Match history' })).toHaveAttribute(
      'href',
      '/streamers',
    )
  })
})
