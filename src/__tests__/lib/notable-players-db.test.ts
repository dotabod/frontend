import { ObjectId } from 'mongodb'
import type { Collection, WithId } from 'mongodb'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createNotablePlayersDatabase } from '@/lib/notable-players-db'

type WithCollection = Parameters<typeof createNotablePlayersDatabase>[0]
type NotablePlayers = Parameters<Parameters<WithCollection>[0]>[0]
type PlayerDocument =
  NotablePlayers extends Pick<Collection<infer Schema>, 'findOne'> ? Schema : never

const id = '64b7f0c2a1b2c3d4e5f60718'
const createdAt = new Date('2026-12-01T00:00:00.000Z')
const stored: WithId<PlayerDocument> = {
  _id: new ObjectId(id),
  account_id: 1234,
  addedBy: 'streamer',
  channel: '32474777',
  createdAt,
  name: 'Player',
}

const toArray = vi.fn<() => Promise<WithId<PlayerDocument>[]>>()
const sort = vi.fn<(order: Record<string, number>) => { toArray: typeof toArray }>()
const collection = {
  deleteOne: vi.fn<(filter: { _id: ObjectId }) => Promise<{ deletedCount: number }>>(),
  find: vi.fn<(filter: { channel: string }) => { sort: typeof sort }>(),
  findOne: vi.fn<NotablePlayers['findOne']>(),
  findOneAndUpdate: vi.fn<NotablePlayers['findOneAndUpdate']>(),
  insertOne: vi.fn<NotablePlayers['insertOne']>(),
}
const database = createNotablePlayersDatabase(
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions, typescript/no-unsafe-type-assertion -- SAFETY: The fake implements every collection method the database calls.
  async (operation) => await operation(collection as unknown as NotablePlayers),
)

describe(createNotablePlayersDatabase, () => {
  beforeEach(() => {
    sort.mockReturnValue({ toArray })
    collection.find.mockReturnValue({ sort })
  })

  it('lists one channel by name, with string IDs and null for missing fields', async () => {
    toArray.mockResolvedValue([stored])

    const [player] = await database.list('32474777')

    expect(collection.find).toHaveBeenCalledWith({ channel: '32474777' })
    expect(sort).toHaveBeenCalledWith({ name: 1 })
    expect(player).toMatchObject({ account_id: 1234, id, name: 'Player' })
    expect(player).toMatchObject({ country_code: null, is_pro: null, team_id: null })
    expect(player).not.toHaveProperty('_id')
  })

  it('returns the inserted ID as a string when creating a player', async () => {
    collection.insertOne.mockResolvedValue({ acknowledged: true, insertedId: new ObjectId(id) })

    await expect(
      database.create({
        account_id: 1234,
        addedBy: null,
        channel: '32474777',
        createdAt,
        name: 'Player',
      }),
    ).resolves.toMatchObject({ addedBy: null, country_code: null, createdAt, id })
  })

  it('looks up ownership by both player ID and channel', async () => {
    collection.findOne.mockResolvedValueOnce(stored).mockResolvedValueOnce(null)

    await expect(database.findOwnership('32474777', id)).resolves.toStrictEqual({
      addedBy: 'streamer',
      country_code: null,
      createdAt,
      name: 'Player',
    })
    expect(collection.findOne.mock.calls[0][0]).toStrictEqual({
      _id: new ObjectId(id),
      channel: '32474777',
    })
    await expect(database.findOwnership('another-channel', id)).resolves.toBeNull()
  })

  it('finds an account only within its channel', async () => {
    collection.findOne.mockResolvedValue(null)

    await expect(database.findByAccountId('32474777', 1234)).resolves.toBeNull()
    expect(collection.findOne).toHaveBeenCalledWith({ account_id: 1234, channel: '32474777' })
  })

  it('updates and deletes by ID, and rejects when the player is gone', async () => {
    collection.findOneAndUpdate.mockResolvedValueOnce({ ...stored, name: 'Renamed' })
    collection.findOneAndUpdate.mockResolvedValueOnce(null)
    collection.deleteOne.mockResolvedValue({ deletedCount: 0 })
    const change = { account_id: 1234, name: 'Renamed' }

    await expect(database.update(id, change)).resolves.toMatchObject({ id, name: 'Renamed' })
    await expect(database.update(id, change)).rejects.toThrow('Notable player not found')
    await expect(database.delete(id)).rejects.toThrow('Notable player not found')
    expect(collection.deleteOne).toHaveBeenCalledWith({ _id: new ObjectId(id) })
  })
})
