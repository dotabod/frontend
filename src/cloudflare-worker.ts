import { PrismaPg } from '@prisma/adapter-pg'
import { withIsolationScope } from '@sentry/nextjs'
import vinextWorker from 'vinext/server/fetch-handler'
import type { ExecutionContextLike } from 'vinext/shims/request-context'
import { runWithExecutionContext } from 'vinext/shims/request-context'

import { createCloudflarePrismaClient } from './lib/db'
import { createInstallResponse } from './lib/install-script'
import installScript from './lib/private/install.ps1?raw'
import { runScheduledJobs } from './lib/scheduled-jobs'
import { finishWrite } from './lib/server/finish-writes'
import { holdUntilSent } from './lib/server/hold-until-sent'
import { nameUserAgent } from './lib/server/name-user-agent'
import { withPagePolicy } from './lib/server/page-policy'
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

// Requests and cron runs share a Worker isolate. Without a scope of its own, one request's user
// would be attached to the errors of everyone who comes after. vinext only starts Sentry during
// a request, which is too late for isolation and never happens before a cron run.
const withSentry = async <T>(run: () => Promise<T>): Promise<T> => {
  await import('../sentry.server.config')
  return await withIsolationScope(run)
}

// Payments reconcile first, so a crypto payment that just confirmed is credited before
// The expiry pass looks at its subscription.
const jobs = [
  async () => {
    const { reconcileNowPaymentsInvoices } = await import('./lib/nowpayments-reconcile')
    await reconcileNowPaymentsInvoices()
  },
  async () => {
    const { expireLapsedSubscriptions } = await import('./lib/expire-lapsed-subscriptions')
    await expireLapsedSubscriptions()
  },
  async () => {
    const { checkPaypalRefunds } = await import('./lib/paypal-refund-check')
    await checkPaypalRefunds()
  },
]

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
    if (['GET', 'HEAD'].includes(request.method) && url.pathname === '/api/install') {
      return createInstallResponse(request, installScript)
    }

    const respond = async (execution: ExecutionContextLike) =>
      await withSentry(async () => await worker.fetch(nameUserAgent(request), env, execution))
    const render = async () =>
      await database.run(env.HYPERDRIVE, context, async (execution) =>
        holdUntilSent(
          await runWithExecutionContext(execution, async () => await respond(execution)),
          execution,
        ),
      )
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return await finishWrite(context, render)
    }
    const renderPage = async () => await withPagePolicy(render)
    const version = process.env.DOTABOD_PAGE_CACHE_VERSION
    if (
      process.env.NODE_ENV !== 'production' ||
      version === undefined ||
      process.env.IS_IN_MAINTENANCE_MODE === 'true' ||
      process.env.NEXT_PUBLIC_IS_IN_MAINTENANCE_MODE === 'true'
    ) {
      return await renderPage()
    }
    return await servePublicPage(
      request,
      url,
      context,
      renderPage,
      async () => await caches.open(`dotabod-pages-${version}`),
    )
  },

  // Runs on the cron trigger in wrangler.jsonc. Each job is imported when it runs, not at the top
  // Of the file, so the database client is only created once the bindings and process.env are in place.
  async scheduled(
    _controller: ScheduledControllerLike,
    env: DotabodCloudflareEnv,
    context: ExecutionContextLike,
  ): Promise<void> {
    await withSentry(async () => {
      await database.run(env.HYPERDRIVE, context, async (execution) => {
        await runWithExecutionContext(execution, async () => {
          await runScheduledJobs(jobs)
        })
      })
    })
  },
}
