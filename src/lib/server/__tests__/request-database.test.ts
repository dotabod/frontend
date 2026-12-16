// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

import { createRequestDatabase } from '../request-database'

const setup = () => {
  const disconnect = vi.fn<() => Promise<void>>()
  const create = vi.fn<
    (connectionString: string) => { $disconnect: typeof disconnect; connectionString: string }
  >((connectionString) => ({
    $disconnect: disconnect,
    connectionString,
  }))
  const database = createRequestDatabase(create)
  const context = { waitUntil: vi.fn<(work: Promise<unknown>) => void>() }
  return { context, create, database, disconnect }
}

describe(createRequestDatabase, () => {
  it('never opens a client on a request with no queries', async () => {
    const { database, context, create } = setup()
    await database.run(
      { connectionString: 'unused' },
      context,
      async () => await Promise.resolve('static'),
    )
    expect(create).not.toHaveBeenCalled()
    expect(context.waitUntil).not.toHaveBeenCalled()
    expect(database.current).toThrow('Missing Cloudflare database binding')
  })

  it('shares a lazy client within a request and isolates overlapping requests', async () => {
    const { database, context, create, disconnect } = setup()
    const clients = await Promise.all(
      ['one', 'two'].map(
        async (connectionString) =>
          await database.run({ connectionString }, context, async () => {
            const first = database.current()
            await Promise.resolve()
            expect(database.current()).toBe(first)
            expect(first.connectionString).toBe(connectionString)
            return first
          }),
      ),
    )
    expect(clients[0]).not.toBe(clients[1])
    expect(create).toHaveBeenCalledTimes(2)
    expect(disconnect).toHaveBeenCalledTimes(2)
    expect(context.waitUntil).toHaveBeenCalledTimes(2)
  })

  it('keeps the client until the last background task ends, even on failure', async () => {
    const { database, context, disconnect } = setup()
    const first = Promise.withResolvers<boolean>()
    const last = Promise.withResolvers<boolean>()
    await database.run({ connectionString: 'test' }, context, async (execution) => {
      const client = database.current()
      const job = async () => {
        await first.promise
        expect(database.current()).toBe(client)
        execution.waitUntil(last.promise)
      }
      execution.waitUntil(job())
      await Promise.resolve()
    })
    expect(disconnect).not.toHaveBeenCalled()
    first.resolve(true)
    await context.waitUntil.mock.calls[0][0]
    expect(disconnect).not.toHaveBeenCalled()
    last.reject(new Error('background failure'))
    await expect(context.waitUntil.mock.calls[1][0]).rejects.toThrow('background failure')
    expect(disconnect).toHaveBeenCalledOnce()
  })

  it('releases the client after a failed handler without swallowing the error', async () => {
    const { database, context, disconnect } = setup()
    await expect(
      database.run({ connectionString: 'test' }, context, async () => {
        database.current()
        await Promise.reject(new Error('handler failure'))
      }),
    ).rejects.toThrow('handler failure')
    expect(disconnect).toHaveBeenCalledOnce()
    expect(context.waitUntil).toHaveBeenCalledOnce()
  })
})
