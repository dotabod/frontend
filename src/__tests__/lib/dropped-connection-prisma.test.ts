// @vitest-environment node
import net from 'node:net'
import type { AddressInfo } from 'node:net'

import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'
import { afterEach, describe, expect, it } from 'vitest'

import { isDroppedConnectionError } from '@/lib/dropped-connection-retry'

const message = (type: string, body: Buffer) => {
  const header = Buffer.alloc(5)
  header.write(type)
  header.writeInt32BE(body.length + 4, 1)
  return Buffer.concat([header, body])
}
const loggedIn = Buffer.concat([message('R', Buffer.alloc(4)), message('Z', Buffer.from('I'))])
const severed = message(
  'E',
  Buffer.from('SFATAL\0VFATAL\0C58000\0MEgress connection severed outside of Hyperdrive\0\0'),
)

// Speaks just enough of the Postgres protocol to log in, then fails the first query.
const failingServer = (failQuery: (socket: net.Socket) => void) =>
  net.createServer((socket) => {
    let started = false
    socket.on('error', () => {
      socket.destroy()
    })
    socket.on('data', () => {
      if (started) {
        failQuery(socket)
        return
      }
      started = true
      socket.write(loggedIn)
    })
  })

describe('dropped connections reported by Prisma', () => {
  const cleanups: (() => Promise<void>)[] = []

  afterEach(async () => {
    await Promise.all(
      cleanups.splice(0).map(async (cleanup) => {
        await cleanup()
      }),
    )
  })

  const queryError = async (failQuery: (socket: net.Socket) => void): Promise<Error> => {
    const server = failingServer(failQuery)
    const listening = Promise.withResolvers<boolean>()
    server.listen(0, '127.0.0.1', () => {
      listening.resolve(true)
    })
    await listening.promise
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SAFETY: A TCP server's address is always an AddressInfo.
    const { port } = server.address() as AddressInfo
    const client = new PrismaClient({
      adapter: new PrismaPg({ connectionString: `postgresql://test@127.0.0.1:${port}/test` }),
    })
    cleanups.push(async () => {
      await client.$disconnect()
      server.close()
    })
    try {
      await client.user.count()
    } catch (error) {
      if (error instanceof Error) {
        return error
      }
    }
    throw new Error('The query should have failed')
  }

  it.each([
    {
      fail: (socket: net.Socket) => {
        socket.end()
      },
      name: 'the socket closes',
    },
    {
      fail: (socket: net.Socket) => {
        socket.resetAndDestroy()
      },
      name: 'the socket resets',
    },
    {
      fail: (socket: net.Socket) => {
        socket.end(severed)
      },
      name: 'Hyperdrive severs the query',
    },
  ])('recognizes the error when $name', async ({ fail }) => {
    expect(isDroppedConnectionError(await queryError(fail))).toBeTruthy()
  })
})
