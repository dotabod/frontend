import type { Prisma, SteamAccount, User } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'

import { apiRequest } from './api-fixtures'
import { apiSession, getServerSession } from './session-fixture'

const { GET, PATCH } = await import('@/app/api/settings/accounts/route')
const USER_ID = 'session-user'
const VICTIM_ID = 'victim-user'
const mockSession = (userId?: string) => {
  getServerSession.mockResolvedValue(userId === undefined ? null : apiSession({ id: userId }))
}

type AccountUpdate = Pick<SteamAccount, 'steam32Id' | 'mmr'> & { name?: string; delete?: boolean }
type SelectedAccount = Pick<SteamAccount, 'steam32Id'> &
  Partial<SteamAccount> & { user?: Pick<User, 'id' | 'name'> }
const patchRequest = async (updates: AccountUpdate[], query = '') =>
  await PATCH(
    apiRequest(`/api/settings/accounts${query}`, {
      body: JSON.stringify(updates),
      method: 'PATCH',
    }),
  )

describe('settings/accounts API', () => {
  const accounts: {
    findMany: () => Promise<SelectedAccount[]>
    update: (args: Prisma.SteamAccountUpdateArgs) => Promise<SelectedAccount>
    delete: (args: Prisma.SteamAccountDeleteArgs) => Promise<SelectedAccount>
  } = prisma.steamAccount
  const findMany = vi.spyOn(accounts, 'findMany')
  const update = vi.spyOn(accounts, 'update')
  const remove = vi.spyOn(accounts, 'delete')
  const transaction = vi.spyOn(prisma, '$transaction')

  beforeEach(() => {
    transaction.mockResolvedValue([])
  })

  it('returns 401 instead of accepting query-string identity without a session', async () => {
    mockSession()
    const response = await GET(apiRequest(`/api/settings/accounts?id=${VICTIM_ID}`))

    expect(response.status).toBe(401)
    expect(findMany).not.toHaveBeenCalled()
  })

  it('ignores an id query parameter when an authenticated session is present', async () => {
    mockSession(USER_ID)
    findMany.mockResolvedValue([])
    const response = await GET(apiRequest(`/api/settings/accounts?id=${VICTIM_ID}`))

    expect(response.status).toBe(200)
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [{ userId: USER_ID }, { connectedUserIds: { has: USER_ID } }],
        },
      }),
    )
  })

  it('uses the session owner for PATCH authorization even when id targets another user', async () => {
    mockSession(USER_ID)
    findMany.mockResolvedValue([])
    const response = await patchRequest([{ mmr: 7000, steam32Id: 222 }], `?id=${VICTIM_ID}`)

    expect(response.status).toBe(403)
    expect(findMany).toHaveBeenCalledWith({
      select: { steam32Id: true },
      where: {
        steam32Id: { in: [222] },
        userId: USER_ID,
      },
    })
    expect(update).not.toHaveBeenCalled()
    expect(transaction).not.toHaveBeenCalled()
  })

  it('rejects an oversized account list with a single issue', async () => {
    mockSession(USER_ID)
    const response = await patchRequest(
      Array.from({ length: 501 }, () => ({ mmr: -1, steam32Id: 222 })),
    )

    expect(response.status).toBe(422)
    await expect(response.json()).resolves.toHaveLength(1)
    expect(findMany).not.toHaveBeenCalled()
  })

  it('marks owned accounts editable and linked accounts read-only', async () => {
    mockSession(USER_ID)
    findMany.mockResolvedValue([
      {
        connectedUserIds: ['another-user'],
        leaderboard_rank: 10,
        mmr: 5000,
        name: 'Owned account',
        steam32Id: 111,
        user: { id: USER_ID, name: 'session-user-name' },
      },
      {
        connectedUserIds: [USER_ID],
        leaderboard_rank: null,
        mmr: 4000,
        name: 'Shared account',
        steam32Id: 222,
        user: { id: VICTIM_ID, name: 'victim-name' },
      },
    ])
    const response = await GET(apiRequest('/api/settings/accounts'))

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toStrictEqual({
      accounts: [
        {
          canEdit: true,
          leaderboard_rank: 10,
          mmr: 5000,
          name: 'Owned account',
          steam32Id: 111,
        },
        {
          canEdit: false,
          connectedUserIds: ['victim-name'],
          leaderboard_rank: null,
          mmr: 4000,
          name: 'Shared account',
          steam32Id: 222,
        },
      ],
    })
  })

  it('updates and hard-deletes accounts owned by the session user', async () => {
    mockSession(USER_ID)
    findMany.mockResolvedValue([{ steam32Id: 111 }, { steam32Id: 222 }])
    update.mockResolvedValue({
      mmr: 6000,
      name: 'Owned account',
      steam32Id: 111,
    })
    remove.mockResolvedValue({ steam32Id: 222 })
    const response = await patchRequest([
      { mmr: 6000, name: 'Owned account', steam32Id: 111 },
      { delete: true, mmr: 4000, name: 'Second account', steam32Id: 222 },
    ])

    expect(response.status).toBe(200)
    expect(findMany).toHaveBeenCalledWith({
      select: { steam32Id: true },
      where: {
        steam32Id: { in: [111, 222] },
        userId: USER_ID,
      },
    })
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ where: { steam32Id: 111 } }))
    expect(remove).toHaveBeenCalledWith({ where: { steam32Id: 222 } })
    expect(transaction).toHaveBeenCalledOnce()
  })

  it('rejects a mixed owned and non-owned PATCH before making any writes', async () => {
    mockSession(USER_ID)
    findMany.mockResolvedValue([{ steam32Id: 111 }])
    const response = await patchRequest([
      { mmr: 6000, steam32Id: 111 },
      { mmr: 7000, steam32Id: 222 },
    ])

    expect(response.status).toBe(403)
    expect(update).not.toHaveBeenCalled()
    expect(remove).not.toHaveBeenCalled()
    expect(transaction).not.toHaveBeenCalled()
  })
})
