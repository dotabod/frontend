import { StyleProvider } from '@ant-design/cssinjs'
import { MantineProvider } from '@mantine/core'
import { GoogleAnalytics } from '@next/third-parties/google'
import { App as AntProvider, ConfigProvider } from 'antd'
import type { NextPage } from 'next'
import type { Session } from 'next-auth'

import '@/generated/antd.css'
import '@/styles/tailwind.css'
import '@/styles/crypto-animations.css'
import { SessionProvider } from 'next-auth/react'
import type { AppProps } from 'next/app'

import '@mantine/core/styles/baseline.css'
import '@mantine/core/styles/default-css-variables.css'
import '@mantine/core/styles/global.css'
import '@mantine/core/styles/Center.css'
import '@mantine/core/styles/Progress.css'
import Head from 'next/head'
import { useRouter } from 'next/router'
import Script from 'next/script'
import type { ReactElement, ReactNode } from 'react'

import 'antd/dist/reset.css'
import 'focus-visible'

import ErrorBoundary from '@/components/error-boundary'
import { HydratedContent } from '@/components/hydrated-content'
import { useSentrySession } from '@/components/sentry-session'
import { SubscriptionProvider } from '@/contexts/subscription-context'
import { SubscriptionProviderMain } from '@/hooks/subscription-provider'
import { useCookiePreferences } from '@/lib/cookie-manager'
import themeConfig, { tagConfig } from '@/lib/theme/theme-config'

export type NextPageWithLayout<P = object, IP = P> = NextPage<P, IP> & {
  getLayout?: (page: ReactElement) => ReactNode
}

type AppPropsWithLayout = AppProps<{ session?: Session | null }> & {
  Component: NextPageWithLayout
}

// Consent changes update scripts without re-rendering the route and every UI provider.
const ConsentScripts = () => {
  const { preferences: cookieConsent, hasConsented } = useCookiePreferences()
  return (
    <>
      {/* Only load Google Analytics if explicit consent has been given */}
      {hasConsented && cookieConsent.analytics && (
        <GoogleAnalytics gaId={process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? ''} />
      )}

      {/* Google Tag Manager with consent mode - only load if consent has been given */}
      {hasConsented && (
        <Script id='gtm-consent-mode' strategy='afterInteractive'>
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('consent', 'default', {
              'analytics_storage': '${cookieConsent.analytics ? 'granted' : 'denied'}',
              'ad_storage': '${cookieConsent.marketing ? 'granted' : 'denied'}',
              'functionality_storage': '${cookieConsent.necessary ? 'granted' : 'denied'}',
              'personalization_storage': '${cookieConsent.preferences ? 'granted' : 'denied'}'
            });
          `}
        </Script>
      )}
    </>
  )
}

const SessionScripts = () => {
  useSentrySession()
  return <ConsentScripts />
}

// Use of the <SessionProvider> is mandatory to allow components that call
// `useSession()` anywhere in your application to access the `session` object.
const App = ({ Component, pageProps: { session, ...pageProps } }: AppPropsWithLayout) => {
  const router = useRouter()

  const isPublicOverlayRoute = router.pathname === '/overlay/[userId]'

  // Use the layout defined at the page level, if available
  const getLayout = Component.getLayout ?? ((page) => page)

  const content = (
    <ConfigProvider theme={themeConfig} tag={tagConfig}>
      <Head>
        <meta name='viewport' content='width=device-width, initial-scale=1, viewport-fit=cover' />
      </Head>
      {isPublicOverlayRoute ? <ConsentScripts /> : <SessionScripts />}

      <MantineProvider>
        <AntProvider className='min-w-0'>
          <ErrorBoundary>{getLayout(<Component {...pageProps} />)}</ErrorBoundary>
        </AntProvider>
      </MantineProvider>
    </ConfigProvider>
  )

  const appContent = (
    <SubscriptionProviderMain>
      <SubscriptionProvider>
        {/* Match the build-time stylesheet. Other controls install their own rules
            before HydratedContent reveals the page. */}
        <StyleProvider hashPriority='high'>
          {/* The homepage ships its above-the-fold styles in the initial CSS. */}
          {isPublicOverlayRoute || router.pathname === '/' ? (
            content
          ) : (
            <HydratedContent>{content}</HydratedContent>
          )}
        </StyleProvider>
      </SubscriptionProvider>
    </SubscriptionProviderMain>
  )

  if (isPublicOverlayRoute) {
    // The overlay is socket-driven. Its UI providers and CSS-in-JS work can
    // wait until the browser has a real viewport, settings and a transport.
    return <HydratedContent clientOnly>{appContent}</HydratedContent>
  }

  return (
    <SessionProvider session={session} refetchOnWindowFocus={false} refetchWhenOffline={false}>
      {appContent}
    </SessionProvider>
  )
}

export default App
