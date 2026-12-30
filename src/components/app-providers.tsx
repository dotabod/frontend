'use client'

import { StyleProvider } from '@ant-design/cssinjs'
import { MantineProvider } from '@mantine/core'
import { GoogleAnalytics } from '@next/third-parties/google'
import { App as AntProvider, ConfigProvider } from 'antd'
import type { Session } from 'next-auth'
import { SessionProvider } from 'next-auth/react'
import { usePathname } from 'next/navigation'
import Script from 'next/script'
import type { ReactNode } from 'react'
import 'focus-visible'

import ErrorBoundary from '@/components/error-boundary'
import { HydratedContent } from '@/components/hydrated-content'
import { PageSession } from '@/components/page-session'
import { useSentrySession } from '@/components/sentry-session'
import { SubscriptionProvider } from '@/contexts/subscription-context'
import { SubscriptionProviderMain } from '@/hooks/subscription-provider'
import { googleConsent, useCookiePreferences } from '@/lib/cookie-manager'
import { useHydrated } from '@/lib/hooks/use-hydrated'
import { useSessionRenewal, useSessionSync } from '@/lib/session-sync'
import { showsBeforeScripts } from '@/lib/shows-before-scripts'
import themeConfig, { tagConfig } from '@/lib/theme/theme-config'

// Consent changes update scripts without re-rendering the route and every UI provider.
const ConsentScripts = () => {
  const { preferences } = useCookiePreferences()
  if (!preferences.analytics) {
    return null
  }
  return (
    <>
      {/* Google reads the consent state when its tag starts, so this has to run first. Later
          changes go through cookie-manager. */}
      <Script id='google-consent-mode' strategy='afterInteractive'>
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('consent', 'default', ${JSON.stringify(googleConsent(preferences))});
        `}
      </Script>
      <GoogleAnalytics gaId={process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? ''} />
    </>
  )
}

// oxlint-disable-next-line sonarjs/function-name -- This is a component, but it only runs effects and renders nothing.
const SessionEffects = ({ sessionFromServer }: { sessionFromServer: boolean }) => {
  useSentrySession()
  useSessionSync(sessionFromServer)
  useSessionRenewal()
  return null
}

const DataProviders = ({ children }: { children: ReactNode }) => (
  <SubscriptionProviderMain>
    <SubscriptionProvider>
      {/* Match the build-time stylesheet. Controls it lacks install their own rules in the
          browser, so pages that use them stay hidden until then. */}
      <StyleProvider hashPriority='high'>{children}</StyleProvider>
    </SubscriptionProvider>
  </SubscriptionProviderMain>
)

const UiProviders = ({ children }: { children: ReactNode }) => (
  <ConfigProvider theme={themeConfig} tag={tagConfig}>
    <ConsentScripts />
    <MantineProvider>
      <AntProvider className='min-w-0'>
        <ErrorBoundary>{children}</ErrorBoundary>
      </AntProvider>
    </MantineProvider>
  </ConfigProvider>
)

// SessionProvider is mandatory for components that call `useSession()`.
export const AppProviders = ({
  children,
  session,
}: {
  children: ReactNode
  session?: Session | null
}) => {
  // After a link from another layout, the old provider's cleanup makes this one fetch the session
  // anyway. Let it start without one then, so sign-outs wait for that request. PageSession covers it.
  // Both readers below use only the value from their first render.
  const initialSession = useHydrated() ? undefined : (session ?? undefined)
  const content = <UiProviders>{children}</UiProviders>
  const pathname = usePathname()
  return (
    <SessionProvider
      session={initialSession}
      refetchOnWindowFocus={false}
      refetchWhenOffline={false}
    >
      <PageSession session={session}>
        <SessionEffects sessionFromServer={Boolean(initialSession)} />
        <DataProviders>
          {/* The homepage ships its above-the-fold styles in the initial CSS. */}
          {pathname === '/' ? (
            content
          ) : (
            <HydratedContent showsFirst={showsBeforeScripts(pathname)}>{content}</HydratedContent>
          )}
        </DataProviders>
      </PageSession>
    </SessionProvider>
  )
}

// The overlay is socket-driven. Its UI providers and CSS-in-JS work can
// wait until the browser has a real viewport, settings and a transport.
export const OverlayProviders = ({ children }: { children: ReactNode }) => (
  <HydratedContent clientOnly>
    <DataProviders>
      <UiProviders>{children}</UiProviders>
    </DataProviders>
  </HydratedContent>
)
