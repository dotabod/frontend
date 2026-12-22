import { Button } from 'antd'
import Link from 'next/link'
import type { ReactElement } from 'react'

import { CookieTable } from '@/components/cookie-table'
import HomepageShell from '@/components/Homepage/homepage-shell'
import { categoryOrder, cookieCategories } from '@/lib/cookie-categories'
import { showCookieConsentSettings, useCookiePreferences } from '@/lib/cookie-manager'
import type { NextPageWithLayout } from '@/pages/_app'

const ManageChoices = () => {
  const { optedOut } = useCookiePreferences()
  return (
    <div className='my-6 rounded-lg border border-gray-600 p-6 text-center'>
      <h2 className='mb-4 text-xl font-semibold'>Change your choices</h2>
      <p className='mb-6 text-sm'>
        {optedOut
          ? 'Opt-Out Request Honored. Your browser sends a Global Privacy Control signal, so analytics and marketing are off.'
          : 'Turn optional cookies on or off whenever you like.'}
      </p>
      <Button type='primary' onClick={showCookieConsentSettings}>
        Your Privacy Choices
      </Button>
    </div>
  )
}

const CookiePolicyPage: NextPageWithLayout = () => (
  <div className='mx-auto max-w-4xl p-6 font-sans'>
    <h1 className='mb-2 text-3xl font-bold'>COOKIE POLICY</h1>
    <p className='mb-8'>
      <strong>Last updated December 22, 2026</strong>
    </p>

    <section className='mb-8'>
      <h2 className='mb-4 text-2xl font-semibold'>The short version</h2>
      <p className='mb-4'>
        Dotabod uses a few cookies to sign you in and keep the site working. Everything else is
        optional and stays off unless you turn it on. Browsing the site does not count as agreeing.
      </p>
      <p className='mb-4'>
        This applies to everyone, wherever you live. We do not show third-party ads.
      </p>
    </section>

    <ManageChoices />

    <section className='mb-8'>
      <h2 className='mb-4 text-2xl font-semibold'>What cookies are</h2>
      <p className='mb-4'>
        Cookies are small text files that a site stores in your browser. We also use local storage
        and session storage, which do a similar job. This policy covers all of them. Session cookies
        go away when you close your browser, and the others last for the time shown below.
      </p>
    </section>

    {categoryOrder.map((key) => {
      const { cookies, description, title } = cookieCategories[key]
      return (
        <section className='mb-8' key={key}>
          <h2 className='mb-4 text-2xl font-semibold'>{title}</h2>
          <p className='mb-4'>{description}</p>
          <CookieTable cookies={cookies} />
        </section>
      )
    })}

    <section className='mb-8'>
      <h2 className='mb-4 text-2xl font-semibold'>Other companies involved</h2>
      <p className='mb-4'>
        <a href='https://policies.google.com/privacy' target='_blank' rel='noreferrer'>
          Google
        </a>{' '}
        provides analytics,{' '}
        <a href='https://legal.hubspot.com/privacy-policy' target='_blank' rel='noreferrer'>
          HubSpot
        </a>{' '}
        provides support chat and visit tracking, and{' '}
        <a href='https://sentry.io/privacy/' target='_blank' rel='noreferrer'>
          Sentry
        </a>{' '}
        provides error reports. Stripe, PayPal, NOWPayments and Twitch set their own cookies when
        you go to their sites to pay or sign in.
      </p>
    </section>

    <section className='mb-8'>
      <h2 className='mb-4 text-2xl font-semibold'>Global Privacy Control</h2>
      <p className='mb-4'>
        If your browser or an extension sends a{' '}
        <a href='https://globalprivacycontrol.org/' target='_blank' rel='noreferrer'>
          Global Privacy Control
        </a>{' '}
        signal, we treat it as a request to opt out. Analytics and marketing stay off in that
        browser, even if you allowed them earlier.
      </p>
    </section>

    <section className='mb-8'>
      <h2 className='mb-4 text-2xl font-semibold'>How long your choice lasts</h2>
      <p className='mb-4'>
        We remember your choice for 6 months, then ask again. We also ask again if we start using
        optional cookies for something new. When you turn a category off, we delete the cookies it
        set on dotabod.com. You can also delete or block cookies in your browser settings, but
        blocking the necessary ones stops sign-in from working.
      </p>
    </section>

    <section className='mb-8'>
      <h2 className='mb-4 text-2xl font-semibold'>Questions</h2>
      <p className='mb-4'>
        Email <a href='mailto:privacy@dotabod.com'>privacy@dotabod.com</a>. Our{' '}
        <Link href='/privacy-policy'>Privacy Policy</Link> covers the rest of the data we handle.
      </p>
    </section>
  </div>
)

CookiePolicyPage.getLayout = function getLayout(page: ReactElement) {
  return (
    <HomepageShell
      seo={{
        canonicalUrl: 'https://dotabod.com/cookies',
        description: 'Which cookies Dotabod uses, what they do, and how to change your choices.',
        title: 'Cookie Policy | Dotabod',
      }}
    >
      {page}
    </HomepageShell>
  )
}

export default CookiePolicyPage
