import { AsyncLocalStorage } from 'node:async_hooks'

import type { ExecutionContextLike } from 'vinext/shims/request-context'

interface RequestClient {
  $disconnect: () => Promise<void>
}

// Workers can interleave requests in one isolate. A connection (and even a pending
// Prisma promise) belongs to the event that created it, never to the isolate.
export const createRequestDatabase = <Client extends RequestClient>(
  createClient: (connectionString: string) => Client,
) => {
  interface Scope {
    binding: DotabodHyperdriveBinding
    client?: Client
  }
  const storage = new AsyncLocalStorage<Scope>()

  const current = () => {
    const scope = storage.getStore()
    if (!scope) {
      throw new Error('Missing Cloudflare database binding')
    }
    scope.client ??= createClient(scope.binding.connectionString)
    return scope.client
  }

  const run = async <T>(
    binding: DotabodHyperdriveBinding,
    context: ExecutionContextLike,
    handler: (execution: ExecutionContextLike) => Promise<T>,
  ): Promise<T> => {
    const scope: Scope = { binding }
    // Gift credit and contact enrichment jobs can still query after the HTTP
    // response. Keep the client alive through their last waitUntil, including
    // nested jobs, without delaying the response or swallowing a rejection.
    let pending = 1
    const release = () => {
      pending -= 1
      if (pending === 0 && scope.client) {
        context.waitUntil(scope.client.$disconnect())
      }
    }
    const track = async (work: Promise<unknown>) => {
      pending += 1
      try {
        await work
      } finally {
        release()
      }
    }
    const execution: ExecutionContextLike = {
      ...context,
      passThroughOnException: context.passThroughOnException?.bind(context),
      waitUntil(work) {
        context.waitUntil(track(work))
      },
    }
    return await storage.run(scope, async () => {
      try {
        return await handler(execution)
      } finally {
        release()
      }
    })
  }

  return { current, run }
}
