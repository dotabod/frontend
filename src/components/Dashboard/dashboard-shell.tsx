import { Bars3Icon } from '@heroicons/react/24/outline'
import { CopyButton } from '@mantine/core'
import { Button, Drawer, Layout, Menu, theme } from 'antd'
import type { MenuProps } from 'antd'
import { clsx } from 'clsx'
import { Check, Copy } from 'lucide-react'
import { useSession } from 'next-auth/react'
import Head from 'next/head'
import Link from 'next/link'
import { useRouter } from 'next/router'
import type React from 'react'
import { useState } from 'react'
import useSWR from 'swr'

import Banner from '@/components/banner'
import CookieConsent from '@/components/cookie-consent'
import { DisableToggle } from '@/components/Dashboard/disable-toggle'
import { PlanNotice } from '@/components/Dashboard/plan-notice'
import { SubscriptionBadge } from '@/components/Dashboard/subscription-badge'
import HubSpot from '@/components/hub-spot'
import { DarkLogo } from '@/components/logo'
import { PrivacyChoices } from '@/components/privacy-choices'
import { SitePalette } from '@/components/site-palette'
import { useGiftNotification } from '@/components/Subscription/gift-notification'
import { UserAccountNav } from '@/components/user-account-nav'
import { useFeatureAccess, useSubscription } from '@/hooks/use-subscription'
import { useBaseUrl } from '@/lib/hooks/use-base-url'
import { useHydrated } from '@/lib/hooks/use-hydrated'
import useMaybeSignout from '@/lib/hooks/use-maybe-signout'
import { useNotifications } from '@/lib/hooks/use-notifications'
import { reportActionError } from '@/lib/report-error'

import { HelpMenu } from './help-menu'
import { filterNav, findBestMatchingMenuItem, navConfig, navItemToMenuItem } from './navigation'
import { SettingsSearch } from './settings-search'

const { Header, Sider, Content } = Layout

// Add SEO interface
interface SEOProps {
  title?: string
  description?: string
  ogImage?: string
  canonicalUrl?: string
  ogType?: string
  noindex?: boolean
}

// Fetch only rejects when the request never completes, which here is almost always the
// Member leaving the page (e.g. to Stripe checkout), so these stay out of Sentry.
const runInBackground = async function runInBackground(url: string): Promise<void> {
  try {
    await fetch(url)
  } catch (error: unknown) {
    reportActionError('Dashboard setup request failed', error)
  }
}

const DashboardAccount = () => {
  const { data: notificationData, mutate: refreshGiftNotifications } = useNotifications()
  const unreadGifts = notificationData?.notifications.filter(
    (item) => item.type === 'GIFT_SUBSCRIPTION' && item.read !== true,
  )
  const giftDetails = unreadGifts?.[0]

  const dismissGiftNotification = async () => {
    if (giftDetails?.id !== undefined) {
      try {
        // Call API to mark notification as read
        const response = await fetch('/api/notifications', {
          body: JSON.stringify({
            notificationId: giftDetails.id,
          }),
          headers: {
            'Content-Type': 'application/json',
          },
          method: 'POST',
        })

        if (!response.ok) {
          reportActionError(
            'Failed to mark notification as read',
            new Error(`Notification update returned ${response.status}`),
          )
          return
        }

        // Refresh notifications after marking as read
        void refreshGiftNotifications()
      } catch (error) {
        reportActionError('Failed to mark notification as read', error)
      }
    }
  }

  useGiftNotification(
    giftDetails?.type === 'GIFT_SUBSCRIPTION'
      ? { ...giftDetails, totalNotifications: unreadGifts?.length }
      : null,
    () => {
      void dismissGiftNotification()
    },
  )
  return <UserAccountNav />
}

const refreshDashboard = (hasAutoModeratorAccess: boolean) => {
  const lastUpdate = Number(localStorage.getItem('lastSingleRunAPI'))
  const now = Date.now()
  if (now - lastUpdate <= 24 * 60 * 60 * 1000) {
    return
  }
  localStorage.setItem('lastSingleRunAPI', String(now))
  void runInBackground('/api/update-followers')
  if (hasAutoModeratorAccess) {
    void runInBackground('/api/make-dotabod-mod')
  }
}

// Menu configuration is static. Keep the item arrays stable when a route or
// drawer changes so Ant doesn't rebuild every nested label and icon.
const buildMenus = (isAdmin: boolean, isImpersonating: boolean) => {
  const opts = { isAdmin, isImpersonating }
  const bottom = filterNav(navConfig.bottom, opts)
  return {
    adminItems: bottom.flatMap((item) =>
      item.adminOnly === true ? [navItemToMenuItem(item)] : [],
    ),
    primaryItems: filterNav(navConfig.primary, opts).map((item) => navItemToMenuItem(item)),
    utilityItems: bottom.flatMap((item) =>
      item.adminOnly === true ? [] : [navItemToMenuItem(item)],
    ),
  }
}
const adminMenus = buildMenus(true, false)
const userMenus = buildMenus(false, false)
const managerMenus = buildMenus(false, true)

const getMenus = (admin: boolean, managing: boolean) => {
  if (managing) {
    return managerMenus
  }
  return admin ? adminMenus : userMenus
}

interface NavProps {
  current: string
  parentKey: string
  colorBgLayout: string
  items: ReturnType<typeof buildMenus>
  onMenuClick?: MenuProps['onClick']
}

const DashboardNav = ({ current, parentKey, items, colorBgLayout, onMenuClick }: NavProps) => {
  const { primaryItems, adminItems, utilityItems } = items
  const menuStyle = { background: colorBgLayout, borderInlineEnd: 'none' as const }

  return (
    <nav
      aria-label='Dashboard'
      className='dashboard-nav flex h-full min-h-0 flex-col overflow-hidden'
    >
      <div className='flex min-h-18 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-white/8 px-5 py-4'>
        <Link href='/' aria-label='Dotabod home' prefetch={false}>
          <DarkLogo className='h-8 w-auto' />
        </Link>
        <SubscriptionBadge collapsed={false} />
      </div>
      <div className='mx-3 mt-4 shrink-0 rounded-xl border border-white/8 bg-white/3 p-3 text-sm font-medium text-gray-100'>
        <DisableToggle />
      </div>

      <div
        data-testid='dashboard-primary-navigation'
        className='min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-3'
      >
        <Menu
          onClick={onMenuClick}
          selectedKeys={[current]}
          style={menuStyle}
          mode='inline'
          items={primaryItems}
        />
      </div>

      {(utilityItems.length > 0 || adminItems.length > 0) && (
        <div
          data-testid='dashboard-utility-navigation'
          className='max-h-[42%] shrink-0 overflow-y-auto border-t border-white/8 px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]'
        >
          {utilityItems.length > 0 && (
            <Menu
              onClick={onMenuClick}
              selectedKeys={[current]}
              style={menuStyle}
              mode='inline'
              items={utilityItems}
            />
          )}

          {adminItems.length > 0 && (
            <Menu
              onClick={onMenuClick}
              selectedKeys={[current]}
              key={current}
              defaultOpenKeys={parentKey ? [parentKey] : []}
              style={menuStyle}
              mode='inline'
              items={adminItems}
            />
          )}
        </div>
      )}
    </nav>
  )
}

// Route changes and returning to desktop both unmount this drawer so it can
// never obscure the new page, even when a nested link handles the tap.
const MobileMenu = (props: NavProps) => {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const { colorBgLayout } = props
  return (
    <>
      <Button
        type='text'
        aria-label='Open navigation menu'
        className='flex shrink-0 items-center md:hidden!'
        icon={<Bars3Icon className='h-6 w-6 text-gray-200' />}
        onClick={() => {
          setDrawerOpen(true)
        }}
      />
      <Drawer
        placement='left'
        open={drawerOpen}
        onClose={() => {
          setDrawerOpen(false)
        }}
        size={250}
        closable={false}
        rootClassName='md:hidden'
        styles={{
          body: {
            background: colorBgLayout,
            height: '100%',
            overflow: 'hidden',
            padding: 0,
          },
        }}
      >
        <DashboardNav
          {...props}
          onMenuClick={() => {
            setDrawerOpen(false)
          }}
        />
      </Drawer>
    </>
  )
}

const DashboardHead = ({ seo }: { seo?: SEOProps }) => {
  // Default SEO values
  const defaultTitle = 'Dashboard | Dotabod'
  const defaultDescription =
    'Manage your Dotabod settings, commands, and features to enhance your Dota 2 streaming experience.'
  const host =
    process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL ??
    (typeof window === 'undefined' ? 'dotabod.com' : window.location.host)
  const defaultOgImage = `https://${host}/images/welcome.png`
  const defaultUrl = `https://${host}/dashboard`

  // Use SEO props if provided, otherwise use defaults
  const pageTitle = seo?.title ?? defaultTitle
  const pageDescription = seo?.description ?? defaultDescription
  const pageImage = seo?.ogImage ?? defaultOgImage
  const pageUrl = seo?.canonicalUrl ?? defaultUrl
  const pageType = seo?.ogType ?? 'website'
  return (
    <Head>
      <title>{pageTitle}</title>
      <meta name='title' content={pageTitle} />
      <meta name='description' content={pageDescription} />
      <meta property='og:type' content={pageType} />
      <meta property='og:url' content={pageUrl} />
      <meta property='og:title' content={pageTitle} />
      <meta property='og:description' content={pageDescription} />
      <meta property='og:image' content={pageImage} />

      <meta property='twitter:card' content='summary_large_image' />
      <meta property='twitter:url' content={pageUrl} />
      <meta property='twitter:title' content={pageTitle} />
      <meta property='twitter:description' content={pageDescription} />
      <meta property='twitter:image' content={pageImage} />

      {seo?.canonicalUrl !== undefined && <link rel='canonical' href={seo.canonicalUrl} />}

      {/* Dashboard pages should generally not be indexed by search engines */}
      {seo?.noindex === true && <meta name='robots' content='noindex, nofollow' />}
    </Head>
  )
}

const DashboardShell = ({ children, seo }: { children: React.ReactElement; seo?: SEOProps }) => {
  const hydrated = useHydrated()
  const { status, data } = useSession()
  const router = useRouter()
  // `broken` (set by the Sider breakpoint) is our single "is mobile" signal.
  const [broken, setBroken] = useState(false)
  const copyOverlayUrl = useBaseUrl(`overlay/${data?.user?.id ?? ''}`)
  const {
    token: { colorBgLayout },
  } = theme.useToken()
  const { hasAccess: hasAutoModeratorAccess } = useFeatureAccess('autoModerator')
  const { subscription, isLoading } = useSubscription()

  useMaybeSignout()

  useSWR(
    status === 'authenticated' && !isLoading
      ? ['refresh-dashboard', data.user.id, hasAutoModeratorAccess]
      : null,
    () => {
      refreshDashboard(hasAutoModeratorAccess)
    },
    { revalidateOnFocus: false, revalidateOnReconnect: false, shouldRetryOnError: false },
  )

  // The server has the session too, but some pages read `window` while rendering.
  if (!hydrated || status !== 'authenticated') {
    return null
  }

  const [path] = router.asPath.split(/[?#]/u)
  const { key: current, parentKey } = findBestMatchingMenuItem(path || router.pathname)
  const navProps = {
    colorBgLayout,
    current,
    items: getMenus(data.user.role === 'admin', data.user.isImpersonating),
    parentKey,
  }

  return (
    <>
      <DashboardHead seo={seo} />
      <SitePalette />
      <HubSpot />
      <div data-testid='dashboard-viewport' className='h-dvh overflow-hidden bg-gray-950'>
        <Layout className='h-full min-h-0 bg-gray-950'>
          <Sider
            breakpoint='md'
            collapsedWidth={0}
            onBreakpoint={setBroken}
            style={{
              background: colorBgLayout,
            }}
            width={250}
            className='h-dvh shrink-0 overflow-hidden border-e border-white/8'
            trigger={null}
            collapsible
            collapsed={broken}
          >
            {/* On mobile the Sider collapses to 0 width; skip its content so it can't
                leak past the zero-width container — the Drawer handles mobile nav. */}
            {!broken && <DashboardNav {...navProps} />}
          </Sider>

          <Layout className='min-h-0 min-w-0 overflow-hidden bg-gray-950!'>
            <div className='shrink-0'>
              <Banner whatsNewPath='/dashboard/whats-new' />
            </div>

            <Header className='dashboard-toolbar flex h-auto! min-h-16 shrink-0 items-center justify-between gap-1 border-b border-white/8 bg-gray-900! px-2! py-2! leading-normal! sm:gap-3 sm:px-4! md:min-h-18 md:gap-4 md:px-6! lg:px-8!'>
              <div className='flex min-w-0 flex-1 items-center gap-2 md:gap-3'>
                {broken && <MobileMenu key={router.asPath} {...navProps} />}
                <div className='w-full max-w-md min-w-0'>
                  <SettingsSearch />
                </div>
              </div>

              <div className='flex w-fit shrink-0 items-center gap-1 py-1 md:gap-3'>
                <div className='hidden md:block'>
                  <CopyButton value={copyOverlayUrl}>
                    {({ copied, copy }) => (
                      <Button
                        type='default'
                        title={copied ? 'Overlay URL copied' : 'Copy Overlay URL'}
                        className={clsx(copied && 'border-green-600! text-green-600!')}
                        onClick={copy}
                      >
                        {copied ? <Check aria-hidden size={15} /> : <Copy aria-hidden size={15} />}
                        <span className='sr-only lg:not-sr-only'>
                          {copied ? 'Overlay URL copied' : 'Copy Overlay URL'}
                        </span>
                      </Button>
                    )}
                  </CopyButton>
                </div>
                <HelpMenu />
                <DashboardAccount />
              </div>
            </Header>

            <div
              data-testid='dashboard-content-scroll'
              className='min-h-0 flex-1 overflow-y-auto overscroll-contain'
            >
              <div className='flex min-h-full flex-col bg-gray-950'>
                <Content className='dashboard-main @container mx-auto w-full max-w-7xl min-w-0 flex-1 space-y-5 px-4 py-6 sm:space-y-6 sm:px-6 lg:px-8 lg:py-8'>
                  {!isLoading && !data.user.isImpersonating && (
                    <PlanNotice pathname={router.pathname} subscription={subscription} />
                  )}
                  {children}
                </Content>
                <footer className='shrink-0 border-t border-white/8 bg-gray-950 px-6 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-center text-xs text-gray-400'>
                  <PrivacyChoices />
                  <p className='mt-3! mb-0!'>
                    Dota 2 and the Dota 2 logo are registered trademarks of Valve Corporation. This
                    site is not affiliated with Valve Corporation.
                  </p>
                </footer>
              </div>
            </div>
          </Layout>
        </Layout>
      </div>
      <CookieConsent />
    </>
  )
}

export default DashboardShell
