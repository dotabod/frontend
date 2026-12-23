import { PrismaPg } from '@prisma/adapter-pg'
import { withIsolationScope } from '@sentry/nextjs'
import vinextWorker from 'vinext/server/fetch-handler'
import type { ExecutionContextLike } from 'vinext/shims/request-context'
import { runWithExecutionContext } from 'vinext/shims/request-context'

import { createCloudflarePrismaClient } from './lib/db'
import { createInstallResponse } from './lib/install-script'
import installScript from './lib/private/install.ps1?raw'
import { runScheduledJobs } from './lib/scheduled-jobs'
import { servePublicPage } from './lib/server/public-page-cache'
import { createRequestDatabase } from './lib/server/request-database'

interface VinextWorker {
  fetch: (
    request: Request,
    env: DotabodCloudflareEnv,
    context: ExecutionContextLike,
  ) => Promise<Response> | Response
}

interface ScheduledControllerLike {
  cron: string
}

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SAFETY: vinext/server/fetch-handler is the generated Worker entry and exposes the standard fetch handler at runtime.
const worker = vinextWorker as VinextWorker

// Requests share a Worker isolate. Without a scope of its own, one request's user would be
// attached to the errors of everyone who comes after.
const renderIsolated = async (
  request: Request,
  env: DotabodCloudflareEnv,
  execution: ExecutionContextLike,
) => {
  // vinext starts Sentry during the first request. Isolation needs it running before that.
  await import('../sentry.server.config')
  return await withIsolationScope(async () => await worker.fetch(request, env, execution))
}

const database = createRequestDatabase((connectionString) =>
  createCloudflarePrismaClient(new PrismaPg({ connectionString })),
)
globalThis.cloudflarePrisma = database.current

export default {
  async fetch(
    request: Request,
    env: DotabodCloudflareEnv,
    context: ExecutionContextLike,
  ): Promise<Response> {
    const url = new URL(request.url)
    if (request.method === 'GET' && url.pathname === '/api/install') {
      return createInstallResponse(request, installScript)
    }

    const render = async () =>
      await database.run(
        env.HYPERDRIVE,
        context,
        async (execution) =>
          await runWithExecutionContext(
            execution,
            async () => await renderIsolated(request, env, execution),
          ),
      )
    const version = process.env.DOTABOD_PAGE_CACHE_VERSION
    if (
      process.env.NODE_ENV !== 'production' ||
      version === undefined ||
      process.env.IS_IN_MAINTENANCE_MODE === 'true' ||
      process.env.NEXT_PUBLIC_IS_IN_MAINTENANCE_MODE === 'true'
    ) {
      return await render()
    }
    return await servePublicPage(
      request,
      url,
      context,
      render,
      async () => await caches.open(`dotabod-pages-${version}`),
    )
  },

  // Runs on the cron trigger in wrangler.jsonc. The job is imported here, not at the top of the
  // File, so the database client is only created once the bindings and process.env are in place.
  async scheduled(
    _controller: ScheduledControllerLike,
    env: DotabodCloudflareEnv,
    context: ExecutionContextLike,
  ): Promise<void> {
    await database.run(env.HYPERDRIVE, context, async (execution) => {
      await runWithExecutionContext(execution, async () => {
        await runScheduledJobs(async () => {
          const [{ reconcileNowPaymentsInvoices }, { expireLapsedSubscriptions }] =
            await Promise.all([
              import('./lib/nowpayments-reconcile'),
              import('./lib/expire-lapsed-subscriptions'),
            ])
          // Payments reconcile first, so a crypto payment that just confirmed is credited before
          // The expiry pass looks at its subscription.
          await reconcileNowPaymentsInvoices()
          await expireLapsedSubscriptions()
        })
      })
    })
  },
}
