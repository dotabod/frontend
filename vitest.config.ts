import { availableParallelism } from 'node:os'
import path from 'node:path'

import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

// Plain .ts tests that still touch the DOM. Everything else in .ts runs without one.
const domTests = [
  'src/__tests__/instrumentation-client.test.ts',
  'src/__tests__/lib/chunk-reload-listener.test.ts',
  'src/__tests__/lib/chunk-reload.test.ts',
  'src/__tests__/lib/sentry-trace-rate.test.ts',
  'src/__tests__/lib/sentry-url-privacy-sdk.test.ts',
  'src/__tests__/lib/session-sync.test.ts',
  'src/__tests__/lib/translate-dom-guard.test.ts',
  'src/__tests__/pages/sitemap.test.ts',
  'src/components/Dashboard/__tests__/installer-poll.test.ts',
  'src/components/Dashboard/__tests__/seven-tv-polling.test.ts',
  'src/components/Dashboard/__tests__/start-browser-probe.test.ts',
  'src/lib/__tests__/card-pointer.test.ts',
]

const exclude = [
  '.next/',
  'node_modules/',
  '.api/',
  'vitest.setup.ts',
  '**/*.d.ts',
  '**/*.config.*',
]

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  test: {
    coverage: {
      exclude: [
        '.next/',
        'node_modules/',
        '.api/',
        'vitest.setup.ts',
        '**/*.d.ts',
        '**/*.config.*',
        '**/dist/**',
        '**/__tests__/**',
      ],
      include: ['src/components/Overlay/GiftAlert/gift-subscription-alert.tsx'],
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
    },
    // Load environment variables from .env files
    env: loadEnv('', process.cwd(), ''),
    globals: true,
    // Automatically restore mocks between tests
    mockReset: true,
    projects: [
      {
        extends: true,
        ssr: {
          resolve: {
            // DOM tests should load browser exports instead of Sentry's server-only
            // instrumentation graph, which expects a real Node file URL at import time.
            // Vite adds `import` for ESM itself. Listing it here also applies it to require(),
            // which hands pg the ESM build of pg-pool.
            conditions: ['browser', 'default'],
          },
        },
        test: {
          environment: 'happy-dom',
          exclude,
          include: ['**/*.test.tsx', ...domTests],
          name: 'dom',
          setupFiles: ['./vitest.setup.ts'],
        },
      },
      {
        extends: true,
        test: {
          environment: 'node',
          exclude: [...exclude, ...domTests],
          include: ['**/*.test.{ts,mjs,js}'],
          name: 'node',
        },
      },
    ],
    testTimeout: 15_000,
    // Vitest starts about one process per core by default. On a 24-core PC that took 4.7 GB for one
    // run, and several agents test at once. Eight take 2 GB. VITEST_MAX_WORKERS overrides this.
    maxWorkers: Math.min(8, availableParallelism()),
    // Automatically restore stubbed environment variables between tests
    unstubEnvs: true,
  },
})
