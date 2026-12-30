// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

import { holdUntilSent } from '../hold-until-sent'
import { createRequestDatabase } from '../request-database'

const setup = () => {
  const disconnect = vi.fn<() => Promise<void>>()
  const pending: Promise<unknown>[] = []
  const context = {
    waitUntil: (work: Promise<unknown>) => {
      pending.push(work)
    },
  }
  const database = createRequestDatabase(() => ({ $disconnect: disconnect }))
  const respond = async (body: () => ReadableStream | null) =>
    await database.run({ connectionString: 'test' }, context, async (execution) => {
      database.current()
      return await Promise.resolve(
        holdUntilSent(
          new Response(body(), { headers: { 'x-page': 'yes' }, status: 201 }),
          execution,
        ),
      )
    })
  return { disconnect, pending, respond }
}

describe(holdUntilSent, () => {
  it('keeps the database client while a streamed page is still rendering', async () => {
    const { disconnect, pending, respond } = setup()
    const query = Promise.withResolvers<string>()
    const response = await respond(
      () =>
        new ReadableStream({
          pull: async (controller) => {
            controller.enqueue(new TextEncoder().encode(await query.promise))
            controller.close()
          },
        }),
    )
    expect(response.status).toBe(201)
    expect(response.headers.get('x-page')).toBe('yes')
    expect(disconnect).not.toHaveBeenCalled()

    query.resolve('rows')
    await expect(response.text()).resolves.toBe('rows')
    await Promise.all(pending)
    expect(disconnect).toHaveBeenCalledOnce()
  })

  it('releases the client when the visitor leaves', async () => {
    const { disconnect, pending, respond } = setup()
    const cancel = vi.fn<() => void>()
    const response = await respond(() => new ReadableStream({ cancel }))
    await response.body?.cancel()
    await Promise.all(pending)
    expect(cancel).toHaveBeenCalledOnce()
    expect(disconnect).toHaveBeenCalledOnce()
  })

  it('passes a rendering failure on and still releases the client', async () => {
    const { disconnect, pending, respond } = setup()
    const response = await respond(
      () =>
        new ReadableStream({
          pull: () => {
            throw new Error('render failure')
          },
        }),
    )
    await expect(response.text()).rejects.toThrow('render failure')
    await Promise.all(pending)
    expect(disconnect).toHaveBeenCalledOnce()
  })

  it('releases the client at once without a body', async () => {
    const { disconnect, respond } = setup()
    await respond(() => null)
    expect(disconnect).toHaveBeenCalledOnce()
  })
})
