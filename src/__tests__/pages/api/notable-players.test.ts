import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { NotablePlayer } from '@/lib/notable-players-db'

import { createApiMocks } from './api-fixtures'
import { apiSession, getServerSession } from './session-fixture'

const players = await import('@/lib/notable-players-db')
const { default: handler } = await import('@/pages/api/notable-players/index')

const post = async (name: string) => {
  const { req, res } = createApiMocks({ body: { account_id: 1234, name }, method: 'POST' })
  await handler(req, res)
  return res
}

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
    const res = await post('Arteezy')

    expect(res.statusCode).toBe(201)
    expect(create.mock.calls[0][0]).toMatchObject({ account_id: 1234, name: 'Arteezy' })
  })

  it('rejects a name the word filter catches', async () => {
    const res = await post('fuck')

    expect(res.statusCode).toBe(400)
    expect(res._getJSONData()).toMatchObject({
      error: [{ message: 'Name contains inappropriate language. Please revise it.' }],
    })
    expect(create).not.toHaveBeenCalled()
  })
})
