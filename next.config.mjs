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
  // Keep generateMetadata tags in <head> for every visitor. The Worker's page cache ignores user
  // agents, so crawlers would otherwise get a browser's copy with the tags in <body>.
  htmlLimitedBots: /.*/u,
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
    // Production does not resize images, so load them straight from the static files.
    unoptimized: true,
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
    '*': ['node_modules/.prisma/**/*', 'node_modules/@prisma/client/**/*', '.prisma/client/**/*'],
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
  await Promise.resolve([
    {
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        // 30 days for a first rollout.
        { key: 'Strict-Transport-Security', value: 'max-age=2592000' },
      ],
      source: '/:path*',
    },
    // Streamers may frame their overlay URL in other tools, so /overlay/... stays frameable.
    {
      headers: [
        {
          key: 'Content-Security-Policy',
          value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
        },
      ],
      source: '/((?!overlay/).*)',
    },
    ...['/dashboard/:path*', '/overlay/:path*', '/api/:path*'].map((source) => ({
      headers: [{ key: 'X-Robots-Tag', value: 'noindex' }],
      source,
    })),
    // Production serves these files without running this config. See public/_headers.
    {
      headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      source: '/flags/:path*',
    },
  ])

export default withSentryConfig(nextConfig, {
  // Annotate React components in breadcrumbs and session replay.
  reactComponentAnnotation: { enabled: true },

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
    delete: true,
  },

  // The browser reports straight to Sentry. Left unset, a build with VERCEL=1, which our Worker
  // build uses, writes a public relay route into the app's API.
  // oxlint-disable-next-line typescript/no-deprecated -- No other option turns the route off.
  tunnelRoute: false,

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
