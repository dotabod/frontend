import { randomUUID } from 'node:crypto'

import { cloudflare } from '@cloudflare/vite-plugin'
import { sentryVitePlugin } from '@sentry/vite-plugin'
import vinext from 'vinext'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'

// plugin-rsc adds Vite's `node` condition, which outranks `workerd` in Prisma's exports. The Node
// build compiles WebAssembly at runtime, and Workers forbid that.
const resolveForWorkers: Plugin = {
  configEnvironment(name, config) {
    if (name === 'rsc' && config.resolve?.conditions) {
      config.resolve.conditions = config.resolve.conditions.filter(
        (condition) => condition !== 'node',
      )
    }
  },
  enforce: 'post',
  name: 'dotabod:resolve-for-workers',
}

export default defineConfig({
  build: {
    // Hidden maps leave no sourceMappingURL in the bundle. Sentry matches them to
    // Stack frames by the debug ID the plugin below injects.
    sourcemap: 'hidden',
  },
  // HTML references hashed assets, so a new build must never serve a prior build's HTML.
  define: { 'process.env.DOTABOD_PAGE_CACHE_VERSION': JSON.stringify(randomUUID()) },
  legacy: {
    inconsistentCjsInterop: true,
  },
  plugins: [
    vinext(),
    // The App Router renders in the rsc environment, which hands HTML rendering to ssr.
    cloudflare({ viteEnvironment: { childEnvironments: ['ssr'], name: 'rsc' } }),
    resolveForWorkers,
    // Without SENTRY_AUTH_TOKEN it skips the upload but still deletes the maps,
    // So a build never deploys them as public assets.
    sentryVitePlugin({
      authToken: process.env.SENTRY_AUTH_TOKEN,
      org: 'mgates-llc',
      project: 'dotabod-frontend',
      // The release withSentryConfig in next.config.mjs stamps on events. Both fall
      // Back to the git commit SHA when this is unset.
      release: { name: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA },
      sourcemaps: { delete: true },
    }),
  ],
  resolve: {
    alias: {
      '@ant-design/cssinjs': '@ant-design/cssinjs/lib',
    },
  },
})
