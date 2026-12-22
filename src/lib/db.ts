import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'

import { retryReadOnDroppedConnection } from '@/lib/dropped-connection-retry'

// Extend the global object for TypeScript so the singletons survive hot reloads
declare global {
  var prismaGlobal: PrismaClient | undefined
  var cloudflarePrisma: (() => ReturnType<typeof createCloudflarePrismaClient>) | undefined
}

type PrismaClientOptions = NonNullable<ConstructorParameters<typeof PrismaClient>[0]>
type PrismaAdapter = NonNullable<PrismaClientOptions['adapter']>

const isCloudflareRuntime = process.env.DOTABOD_RUNTIME === 'cloudflare'

export const createCloudflarePrismaClient = (adapter: PrismaAdapter) =>
  new PrismaClient({ adapter }).$extends({
    name: 'retry-reads-on-dropped-connection',
    query: {
      $allModels: {
        // oxlint-disable-next-line sonarjs/function-name -- Prisma's query extension API fixes this hook name.
        $allOperations: async ({ args, operation, query }) =>
          await retryReadOnDroppedConnection(operation, async () => await query(args)),
      },
    },
  })

// The adapter connects on the first query. pg waits forever by default, so keep
// the five second limit Prisma applied before it moved to driver adapters.
export const createNodePrismaClient = () =>
  new PrismaClient({
    adapter: new PrismaPg({
      connectionString: process.env.DATABASE_URL,
      connectionTimeoutMillis: 5000,
    }),
  })

const createCloudflarePrismaProxy = () =>
  // oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment, typescript/no-unsafe-type-assertion -- SAFETY: The Proxy forwards every requested member to a real per-request PrismaClient instance.
  new Proxy({} as PrismaClient, {
    get(_target, property) {
      const client = globalThis.cloudflarePrisma?.()
      if (!client) {
        throw new Error('Missing Cloudflare database binding')
      }
      // oxlint-disable-next-line anti-slop/no-reflect-get, typescript/no-unsafe-assignment -- PrismaClient's generated members are only addressable here by the Proxy trap key.
      const value = Reflect.get(client, property, client)

      // oxlint-disable-next-line anti-slop/no-runtime-typeof, typescript/no-unsafe-call, typescript/no-unsafe-member-access, typescript/no-unsafe-return -- Methods must retain the concrete PrismaClient receiver; generated delegates are returned unchanged.
      return typeof value === 'function' ? value.bind(client) : value
    },
  })

const prisma = isCloudflareRuntime
  ? createCloudflarePrismaProxy()
  : (globalThis.prismaGlobal ?? createNodePrismaClient())

// Only store the instance on the global object in development to prevent
// Multiple instances during hot-reloading
if (!isCloudflareRuntime && process.env.VERCEL_ENV !== 'production') {
  globalThis.prismaGlobal = prisma
}

export default prisma
