import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  isDroppedConnectionError,
  retryReadOnDroppedConnection,
} from '@/lib/dropped-connection-retry'

// The forms these reach app code in: the Prisma pg adapter's DriverAdapterError carrying
// Hyperdrive's message, and pg's own error when the socket closes.
const hyperdriveSevered = () =>
  Object.assign(new Error('Egress connection severed outside of Hyperdrive'), {
    name: 'DriverAdapterError',
  })
const socketClosed = () => new Error('Connection terminated unexpectedly')

describe(isDroppedConnectionError, () => {
  it.each([
    hyperdriveSevered(),
    socketClosed(),
    new Error('Timed out while creating a new server connection.'),
    new Error('Node shutting down.'),
    new Error('Connection to the origin database was lost.'),
    new Error('Query failed', { cause: socketClosed() }),
  ])('recognizes a dropped connection: $message', (thrown) => {
    expect(isDroppedConnectionError(thrown)).toBeTruthy()
  })

  it.each([
    new Error('Unique constraint failed on the fields: (`name`)'),
    'Connection terminated unexpectedly',
  ])('ignores anything else: %s', (thrown) => {
    expect(isDroppedConnectionError(thrown)).toBeFalsy()
  })
})

describe(retryReadOnDroppedConnection, () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockReturnValue()
  })

  it.each([
    hyperdriveSevered(),
    new Error('Timed out while creating a new server connection.'),
    new Error('Node shutting down.'),
  ])('runs a read again after a transient failure: $message', async (failure) => {
    const run = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(failure)
      .mockResolvedValueOnce('row')

    await expect(retryReadOnDroppedConnection('findUnique', run)).resolves.toBe('row')
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('retries a read only once', async () => {
    const run = vi.fn<() => Promise<string>>().mockRejectedValue(socketClosed())

    await expect(retryReadOnDroppedConnection('findMany', run)).rejects.toThrow(
      'Connection terminated unexpectedly',
    )
    expect(run).toHaveBeenCalledTimes(2)
  })

  // The first attempt may already have committed.
  it.each([
    hyperdriveSevered(),
    new Error('Timed out while creating a new server connection.'),
    new Error('Node shutting down.'),
  ])('does not retry a write: $message', async (failure) => {
    const run = vi.fn<() => Promise<string>>().mockRejectedValue(failure)

    await expect(retryReadOnDroppedConnection('update', run)).rejects.toBe(failure)
    expect(run).toHaveBeenCalledOnce()
  })

  it('does not retry a read that failed for another reason', async () => {
    const run = vi.fn<() => Promise<string>>().mockRejectedValue(new Error('Invalid argument'))

    await expect(retryReadOnDroppedConnection('findFirst', run)).rejects.toThrow('Invalid argument')
    expect(run).toHaveBeenCalledOnce()
  })
})
