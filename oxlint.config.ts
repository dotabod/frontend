import { defineConfig } from 'oxlint'
import antiSlop from 'ultracite/oxlint/anti-slop'
import core from 'ultracite/oxlint/core'
import { jsPluginSettings, selectJsPlugins } from 'ultracite/oxlint/js-plugins'
import next from 'ultracite/oxlint/next'
import nextJsPlugins from 'ultracite/oxlint/next/js-plugins'
import react from 'ultracite/oxlint/react'
import vitest from 'ultracite/oxlint/vitest'

// eslint-plugin-github currently pulls typescript-eslint, whose parser crashes
// under TypeScript 7. Keep SonarJS and React Doctor active until that stack is
// TS7-compatible again.
const jsPlugins = selectJsPlugins(['sonarjs', 'react-doctor'])

export default defineConfig({
  extends: [core, react, next, vitest, antiSlop, jsPlugins, nextJsPlugins],
  ignorePatterns: [
    ...(core.ignorePatterns ?? []),
    '.agents/**',
    '.claude/**',
    '.cursor/**',
    '.impeccable/**',
    'supabase/.temp/**',
  ],
  jsPlugins: jsPlugins.jsPlugins ?? [],
  options: {
    reportUnusedDisableDirectives: 'error',
    respectEslintDisableDirectives: true,
    typeAware: true,
    typeCheck: true,
  },
  overrides: [
    {
      // Next names route handlers after HTTP methods, and these endpoints never cache what they fetch.
      files: ['src/app/**/route.ts', 'src/app/**/route.tsx'],
      rules: {
        'react-doctor/server-fetch-without-revalidate': 'off',
        'sonarjs/function-name': 'off',
      },
    },
    {
      // The Vitest preset sets these in its own override, so `rules` can't reach them.
      files: ['**/*.{test,spec}.{ts,tsx,js,jsx,mjs}', '**/__tests__/**/*.{ts,tsx,js,jsx,mjs}'],
      plugins: ['vitest'],
      rules: {
        'vitest/padding-around-after-each-blocks': 'off',
        'vitest/padding-around-all': 'off',
        'vitest/padding-around-before-each-blocks': 'off',
        'vitest/padding-around-expect-groups': 'off',
        'vitest/padding-around-test-blocks': 'off',
      },
    },
  ],
  rules: {
    // Blank-line and property-order style. The formatter owns layout, and
    // object keys here are alphabetical, which shorthand grouping would undo.
    'anti-slop/require-readable-spacing': 'off',
    'sonarjs/shorthand-property-grouping': 'off',
    // typescript/consistent-return already covers this and accepts effects that
    // only sometimes need a cleanup.
    'sonarjs/no-inconsistent-returns': 'off',
    'no-unused-vars': [
      'error',
      {
        argsIgnorePattern: '^_',
        caughtErrorsIgnorePattern: '^_',
        destructuredArrayIgnorePattern: '^_',
        varsIgnorePattern: '^_',
      },
    ],
    'typescript/no-explicit-any': 'error',
  },
  settings: jsPluginSettings,
})
