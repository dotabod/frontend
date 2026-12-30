import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { NotablePlayer } from '@/lib/notable-players-db'

import { apiRequest, routeContext } from './api-fixtures'
import { apiSession, getServerSession } from './session-fixture'

const players = await import('@/lib/notable-players-db')
const { POST } = await import('@/app/api/notable-players/route')

const post = async (name: string) =>
  await POST(
    apiRequest('/api/notable-players', { body: { account_id: 1234, name }, method: 'POST' }),
    routeContext({}),
  )

describe('notable players API', () => {
  const database: {
    createNotablePlayer: (
      player: Parameters<typeof players.createNotablePlayer>[0],
    ) => Promise<Partial<NotablePlayer>>
  } = players
  const create = vi.spyOn(database, 'createNotablePlayer')
  const find = vi.spyOn(players, 'findNotablePlayerByAccountId')

  beforeEach(() => {
    getServerSession.mockResolvedValue(apiSession())
    find.mockResolvedValue(null)
    create.mockResolvedValue({ name: 'Arteezy' })
  })

  it('creates a player with an ordinary name', async () => {
    const response = await post('Arteezy')

    expect(response.status).toBe(201)
    expect(create.mock.calls[0][0]).toMatchObject({ account_id: 1234, name: 'Arteezy' })
  })

  it('rejects a name the word filter catches', async () => {
    const response = await post('fuck')

    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toMatchObject({
      error: [{ message: 'Name contains inappropriate language. Please revise it.' }],
    })
    expect(create).not.toHaveBeenCalled()
  })
})
