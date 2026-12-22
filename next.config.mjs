// @ts-check

// This file sets a custom webpack configuration to use your Next.js app
// With Sentry.
// https://nextjs.org/docs/api-reference/next.config.js/introduction
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import { withSentryConfig } from '@sentry/nextjs/config'

/**
 * @type {import('next').NextConfig}
 */
const nextConfig = {
  env: {
    NEXT_PUBLIC_IS_IN_MAINTENANCE_MODE: process.env.IS_IN_MAINTENANCE_MODE,
    NEXT_PUBLIC_LASTFM_API_KEY: process.env.LASTFM_API_KEY,
  },
  experimental: {
    forceSwcTransforms: false,
  },
  images: {
    remotePatterns: [
      {
        hostname: 'avatars.steamstatic.com',
        protocol: 'https',
      },
      {
        hostname: 'static-cdn.jtvnw.net',
        protocol: 'https',
      },
      {
        hostname: 'i.imgur.com',
        protocol: 'https',
      },
      {
        hostname: 'cdn.7tv.app',
        protocol: 'https',
      },
      {
        hostname: 'lastfm.freetls.fastly.net',
        protocol: 'https',
      },
      {
        hostname: 'cdn.frankerfacez.com',
        protocol: 'https',
      },
      {
        hostname: 'cdn.betterttv.net',
        protocol: 'https',
      },
      {
        hostname: 'avatars.akamai.steamstatic.com',
        protocol: 'https',
      },
      {
        hostname: 'avatars.cloudflare.steamstatic.com',
        protocol: 'https',
      },
    ],
  },
  // `standalone` bundles a `node server.js` for self-hosting and is only for that. On Vercel
  // (Next 16) it breaks the build: `onBuildComplete` chmods `.next/output/static/404.html`,
  // which standalone relocates, so the deploy fails with ENOENT. Vercel already traces the
  // Prisma engines via outputFileTracingIncludes below, so standalone isn't needed there —
  // only emit it off-Vercel (this repo has no Docker self-host today, but keep it safe).
  output: process.env.VERCEL === undefined || process.env.VERCEL === '' ? 'standalone' : undefined,
  // Tell Next.js to copy the Prisma engines to the standalone output
  outputFileTracingExcludes: {
    '*': [
      'node_modules/@swc/core-linux-x64-gnu',
      'node_modules/@swc/core-linux-x64-musl',
      'node_modules/esbuild-linux-64/bin',
    ],
  },
  outputFileTracingIncludes: {
    '*': [
      'node_modules/.prisma/**/*',
      'node_modules/.prisma-mongo/**/*',
      'node_modules/@prisma/client/**/*',
      '.prisma/client/**/*',
      '.prisma-mongo/client/**/*',
    ],
    '/api/latest-post': ['./src/pages/blog/**/*.md'],
  },
  productionBrowserSourceMaps: true,
  reactStrictMode: true,
  async redirects() {
    const redirects = [
      {
        destination: '/api/install',
        permanent: false,
        source: '/install',
      },
      {
        destination: '/dashboard/help',
        permanent: false,
        source: '/dashboard/troubleshoot',
      },
    ]

    if (process.env.IS_IN_MAINTENANCE_MODE === 'true') {
      for (const source of ['/', '/login', '/verify']) {
        redirects.push({ destination: '/maintenance', permanent: false, source })
      }
    }

    return await Promise.resolve(redirects)
  },
  async rewrites() {
    return await Promise.resolve([
      {
        destination: 'https://ws.audioscrobbler.com/:path*',
        source: '/lastfm-proxy/:path*',
      },
    ])
  },
  transpilePackages: [
    '@ant-design',
    '@ant-design/cssinjs',
    '@rc-component/async-validator',
    '@rc-component/color-picker',
    '@rc-component/context',
    '@rc-component/mini-decimal',
    '@rc-component/mutate-observer',
    '@rc-component/portal',
    '@rc-component/qrcode',
    '@rc-component/tour',
    '@rc-component/util',
    '@rc-component/trigger',
    'antd',
    'rc-input-number',
    'rc-input',
    'rc-mentions',
    'rc-menu',
    'rc-motion',
    'rc-notification',
    'rc-pagination',
    'rc-picker',
    'rc-table',
    'rc-textarea',
    'rc-tooltip',
    'rc-tree',
    'rc-util',
  ],
  turbopack: {
    resolveAlias: {
      '@ant-design/cssinjs': '@ant-design/cssinjs/lib',
    },
  },
  /** @param {{ resolve: { alias: Record<string, string> } }} config - Webpack configuration from Next.js. */
  webpack: (config, { dev, isServer }) => {
    // Fix for the "Cannot read properties of null (reading '1')" error in production
    if (!dev && !isServer) {
      Object.assign(config.resolve.alias, {
        '@ant-design/cssinjs': '@ant-design/cssinjs/lib',
      })
    }
    return config
  },
}

nextConfig.headers = async () =>
  await Promise.resolve(
    ['/dashboard/:path*', '/overlay/:path*', '/api/:path*'].map((source) => ({
      headers: [{ key: 'X-Robots-Tag', value: 'noindex' }],
      source,
    })),
  )

export default withSentryConfig(nextConfig, {
  // Annotate React components in breadcrumbs and session replay.
  // Turbopack equivalent of webpack.reactComponentAnnotation (Sentry >= 10.43.0).
  _experimental: {
    turbopackReactComponentAnnotation: {
      enabled: true,
    },
  },

  // For all available options, see:
  // https://github.com/getsentry/sentry-webpack-plugin#options

  org: 'mgates-llc',
  project: 'dotabod-frontend',

  release: {
    name: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA,
  },

  // Only print logs for uploading source maps in CI
  silent: process.env.CI === undefined || process.env.CI === '',

  // Comment out the property that's causing the linter error
  // TranspileClientSDK: true,

  // Hides source maps from generated client bundles
  sourcemaps: {
    assets: './**/*.map',
    deleteSourcemapsAfterUpload: true,
  },

  // Uncomment to route browser requests to Sentry through a Next.js rewrite to circumvent ad-blockers.
  // This can increase your server load as well as your hosting bill.
  // Note: Check that the configured route will not match with your Next.js middleware, otherwise reporting of client-
  // Side errors will fail.
  // TunnelRoute: "/monitoring",

  // Webpack-only options; ignored under the default Turbopack build (Next 16),
  // So they only take effect with `next build --webpack`.
  webpack: {
    // Automatic instrumentation of Vercel Cron Monitors
    automaticVercelMonitors: true,
    // Tree-shake Sentry logger statements to reduce bundle size
    treeshake: {
      removeDebugLogging: true,
    },
  },

  // Upload a larger set of source maps for prettier stack traces (increases build time)
  widenClientFileUpload: true,
})
