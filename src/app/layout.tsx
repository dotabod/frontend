import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'

import '@/generated/antd.css'
import '@/styles/tailwind.css'
import '@/styles/crypto-animations.css'
import '@mantine/core/styles/baseline.css'
import '@mantine/core/styles/default-css-variables.css'
import '@mantine/core/styles/global.css'
import '@mantine/core/styles/Center.css'
import '@mantine/core/styles/Progress.css'
import 'antd/dist/reset.css'
import { oldBrowserSupport } from '@/lib/old-browser-support'

export const metadata: Metadata = {
  icons: {
    apple: { sizes: '180x180', url: '/apple-touch-icon.png' },
    icon: [
      { sizes: '32x32', type: 'image/png', url: '/favicon-32x32.png' },
      { sizes: '16x16', type: 'image/png', url: '/favicon-16x16.png' },
    ],
    other: { color: '#5bbad5', rel: 'mask-icon', url: '/safari-pinned-tab.svg' },
  },
  manifest: '/site.webmanifest',
  metadataBase: new URL('https://dotabod.com'),
  other: { 'msapplication-TileColor': '#da532c' },
  title: 'Dotabod',
}

export const viewport: Viewport = {
  initialScale: 1,
  themeColor: '#000000',
  viewportFit: 'cover',
  width: 'device-width',
}

const RootLayout = ({ children }: { children: ReactNode }) => (
  <html className='h-full bg-transparent' lang='en'>
    <head>
      {/* oxlint-disable-next-line react-doctor/nextjs-no-native-script -- It has to run before any bundled module, and next/script cannot promise that. */}
      <script>{oldBrowserSupport}</script>
    </head>
    <body className='min-h-dvh bg-transparent'>
      <div id='root'>{children}</div>
    </body>
  </html>
)

export default RootLayout
