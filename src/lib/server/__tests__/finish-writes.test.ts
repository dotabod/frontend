import { describe, expect, it, vi } from 'vitest'

import { finishWrite } from '../finish-writes'

describe(finishWrite, () => {
  it('keeps the Worker alive until the write is done', async () => {
    const waitUntil = vi.fn<(work: Promise<unknown>) => void>()
    const write = Promise.withResolvers<Response>()
    const response = finishWrite({ waitUntil }, async () => await write.promise)
    let done = false
    const [[work]] = waitUntil.mock.calls
    const watch = async () => {
      await work
      done = true
    }
    const finished = watch()

    expect(done).toBeFalsy()
    write.resolve(new Response('saved'))
    await finished
    const { status } = await response
    expect(status).toBe(200)
  })

  it('passes a failed write on without a second unhandled error', async () => {
    const waitUntil = vi.fn<(work: Promise<unknown>) => void>()
    const response = finishWrite(
      { waitUntil },
      async () => await Promise.reject(new Error('database offline')),
    )

    await expect(response).rejects.toThrow('database offline')
    await expect(waitUntil.mock.calls[0][0]).resolves.toHaveLength(1)
  })
})
