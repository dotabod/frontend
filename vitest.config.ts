import { availableParallelism } from 'node:os'
import path from 'node:path'

import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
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
    environment: 'happy-dom',
    exclude: ['.next/', 'node_modules/', '.api/', 'vitest.setup.ts', '**/*.d.ts', '**/*.config.*'],
    globals: true,
    // Automatically restore mocks between tests
    mockReset: true,
    setupFiles: ['./vitest.setup.ts'],
    testTimeout: 15_000,
    // Vitest starts about one process per core by default. On a 24-core PC that took 4.7 GB for one
    // run, and several agents test at once. Eight take 2 GB. VITEST_MAX_WORKERS overrides this.
    maxWorkers: Math.min(8, availableParallelism()),
    // Automatically restore stubbed environment variables between tests
    unstubEnvs: true,
  },
})
