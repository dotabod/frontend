import type { GetServerSidePropsContext } from 'next'
import { createMocks } from 'node-mocks-http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'
import { getServerSideProps } from '@/pages/streamers'

const NOW = new Date('2026-01-31T12:00:00Z')
const CUTOFF = new Date('2026-01-01T12:00:00Z')

const streamer = (id: string, overrides = {}) => ({
  SteamAccount: [],
  displayName: id,
  followers: 10,
  id,
  image: null,
  matches: [],
  mmr: 1000,
  name: id,
  steam32Id: null,
  ...overrides,
})

const load = async () => {
  const { req, res } = createMocks<
    GetServerSidePropsContext['req'],
    GetServerSidePropsContext['res']
  >()
  return await getServerSideProps({ query: {}, req, res, resolvedUrl: '/streamers' })
}

const spyOnReads = () => ({
  accounts: vi.mocked(vi.spyOn(prisma.steamAccount, 'findMany'), { deep: true, partial: true }),
  matches: vi.mocked(vi.spyOn(prisma.matches, 'groupBy'), { deep: true, partial: true }),
  users: vi.mocked(vi.spyOn(prisma.user, 'findMany'), { deep: true, partial: true }),
})

describe('streamers page data', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('reads one grouped last match per roster user instead of every match', async () => {
    const reads = spyOnReads()
    reads.users
      .mockResolvedValueOnce([streamer('live')])
      .mockResolvedValueOnce([
        streamer('ranked', { steam32Id: 1 }),
        streamer('cutoff', { followers: null }),
        streamer('gone'),
      ])
    reads.accounts.mockResolvedValue([
      { leaderboard_rank: null, mmr: 9000, steam32Id: 2, userId: 'ranked' },
      { leaderboard_rank: 50, mmr: 8000, steam32Id: 1, userId: 'ranked' },
    ])
    reads.matches.mockResolvedValue([
      { _max: { updated_at: CUTOFF }, userId: 'cutoff' },
      { _max: { updated_at: new Date('2026-01-31T09:00:00Z') }, userId: 'ranked' },
    ])

    await expect(load()).resolves.toMatchObject({
      props: {
        live: [{ isLive: true, lastMatchLabel: null, name: 'live' }],
        roster: [
          { isLive: false, lastMatchLabel: '3h ago', mmr: 8000, name: 'ranked', standing: 50 },
          { followers: null, lastMatchLabel: '4w ago', mmr: 1000, name: 'cutoff', standing: null },
          // A user whose matches disappear between the two reads keeps a card without a label.
          { lastMatchLabel: null, mmr: 1000, name: 'gone' },
        ],
      },
    })
    expect(reads.users).toHaveBeenCalledTimes(2)
    for (const [args] of reads.users.mock.calls) {
      expect(args?.select).not.toHaveProperty('matches')
    }
    expect(reads.matches).toHaveBeenCalledExactlyOnceWith({
      _max: { updated_at: true },
      by: ['userId'],
      where: { updated_at: { gte: CUTOFF }, userId: { in: ['ranked', 'cutoff', 'gone'] } },
    })
  })

  it('returns empty sections without further reads when nobody has played recently', async () => {
    const reads = spyOnReads()
    reads.users.mockResolvedValue([])

    await expect(load()).resolves.toStrictEqual({ props: { live: [], roster: [] } })
    expect(reads.accounts).not.toHaveBeenCalled()
    expect(reads.matches).not.toHaveBeenCalled()
  })
})
