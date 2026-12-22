import { captureMessage } from '@sentry/nextjs'
import { App, Typography } from 'antd'
import type { GetServerSideProps } from 'next'
import { getServerSession } from 'next-auth/next'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { useEffect } from 'react'
import type { ReactElement } from 'react'

import { Container } from '@/components/container'
import { UserAuthForm } from '@/components/Homepage/auth-form'
import HomepageShell from '@/components/Homepage/homepage-shell'
import { authOptions } from '@/lib/auth'
import type { NextPageWithLayout } from '@/pages/_app'

// Closed set of NextAuth error codes — anything outside this is treated as
// `Unknown` so a crafted URL like `/login?error=<random>` can't generate
// unbounded distinct Sentry issues. https://next-auth.js.org/configuration/pages#error-codes
const KNOWN_AUTH_ERRORS = new Set([
  'Configuration',
  'AccessDenied',
  'Verification',
  'Default',
  'OAuthSignin',
  'OAuthCallback',
  'OAuthCreateAccount',
  'EmailCreateAccount',
  'Callback',
  'OAuthAccountNotLinked',
  'EmailSignin',
  'CredentialsSignin',
  'SessionRequired',
  // Set by the OAuth callback guard in pages/api/auth/[...nextauth].ts
  'SignInExpired',
])

// Outcomes of the visitor's own choices or browser, not failures worth a Sentry event.
const EXPECTED_AUTH_ERRORS = new Set(['AccessDenied', 'SignInExpired'])

const SIGN_IN_EXPIRED_DESCRIPTION = (
  <span>
    Your sign-in didn&apos;t finish in time. Please sign in again, and approve Dotabod on Twitch in
    the same browser window within 15 minutes.
  </span>
)

const GENERIC_LOGIN_ERROR_DESCRIPTION = (
  <span>
    We couldn&apos;t log you in. First, try to login with{' '}
    <a
      href='https://support.google.com/chrome/answer/95464?hl=en&co=GENIE.Platform%3DDesktop'
      target='_blank'
      rel='noreferrer'
    >
      Incognito mode in Chrome
    </a>
    . If that doesn&apos;t work, maybe you already have an account on Dotabod with this email. Try
    to update your email on{' '}
    <a href='https://www.twitch.tv/settings/security' target='_blank' rel='noreferrer'>
      Twitch
    </a>{' '}
    to a new one and then try again. If you need more help, reach out to us through our{' '}
    <Link href='/contact'>contact page</Link>.
  </span>
)

const describeLoginError = function describeLoginError(code: string): ReactElement {
  if (code === 'SignInExpired') {
    return SIGN_IN_EXPIRED_DESCRIPTION
  }
  if (code === 'AccessDenied') {
    return (
      <span>You denied access on Twitch. Try again and approve the requested permissions.</span>
    )
  }
  if (code === 'Verification') {
    return <span>This sign-in link is no longer valid. Please request a new one.</span>
  }
  return GENERIC_LOGIN_ERROR_DESCRIPTION
}

type NotificationApi = ReturnType<typeof App.useApp>['notification']

// Module-level so the error effect below needs no memoized callback in its dependencies.
const showLoginError = function showLoginError(notification: NotificationApi, code: string): void {
  const known = KNOWN_AUTH_ERRORS.has(code) ? code : 'Unknown'
  // Twitch's `?error=access_denied` (Cancel on the consent screen) and a
  // callback without its state cookie are redirected here as
  // `AccessDenied` and `SignInExpired` before NextAuth sees them.
  if (!EXPECTED_AUTH_ERRORS.has(known)) {
    captureMessage('Login error', {
      extra: known === 'Unknown' ? { rawCode: code.slice(0, 100) } : undefined,
      // Fingerprint is bounded by KNOWN_AUTH_ERRORS so unknown codes
      // can't create unbounded Sentry issues.
      fingerprint: ['login-error', known],
      level: 'info',
      tags: { oauthError: known, page: 'login' },
    })
  }

  notification.error({
    description: describeLoginError(code),
    duration: 50_000,
    key: 'login-error',
    message: code === 'SignInExpired' ? 'Sign-in expired' : 'Login error',
  })
}

const Login: NextPageWithLayout = () => {
  const router = useRouter()
  const { notification } = App.useApp()

  useEffect(() => {
    const rawError = router.query.error
    const errorCode = Array.isArray(rawError) ? rawError[0] : rawError
    if (errorCode !== undefined && errorCode !== '') {
      showLoginError(notification, errorCode)
    } else if (router.asPath.toLowerCase().includes('setup-scopes')) {
      notification.info({
        description: (
          <span>
            You&apos;ve been logged out. Please login again to relink your account to Twitch. Reach
            out to us through our <Link href='/contact'>contact page</Link> for more help.
          </span>
        ),
        duration: 50_000,
        key: 'scope-setup',
        message: 'Relink account',
      })
    }
  }, [router.asPath, router.query.error, notification])

  return (
    <Container>
      <div
        style={{ alignItems: 'center', display: 'flex', height: '100%', justifyContent: 'center' }}
      >
        <div style={{ maxWidth: '32rem', width: '100%' }}>
          <div style={{ marginBottom: '2rem', textAlign: 'center' }}>
            <Typography.Title level={2}>Sign in</Typography.Title>
          </div>
          <div>
            <UserAuthForm />
            <Typography.Paragraph
              type='secondary'
              style={{ fontSize: '0.75rem', marginTop: '1rem', textAlign: 'center' }}
            >
              By signing in, you agree to our{' '}
              <Link href='/terms-of-service' prefetch={false} className='underline'>
                Terms of Service
              </Link>
              . Our{' '}
              <Link href='/privacy-policy' prefetch={false} className='underline'>
                Privacy Policy
              </Link>{' '}
              explains how we use your data.
            </Typography.Paragraph>
            <Typography.Paragraph style={{ marginTop: '1rem', textAlign: 'center' }}>
              Only linking Steam for rank commands?{' '}
              <Link href='/verify' prefetch={false} className='text-purple-300! hover:underline'>
                Verify your account
              </Link>
            </Typography.Paragraph>
          </div>
        </div>
      </div>
    </Container>
  )
}

Login.getLayout = function getLayout(page: ReactElement) {
  return (
    <HomepageShell
      seo={{
        description:
          'Sign in to your Dotabod account to access your dashboard and manage your Dota 2 streaming tools.',
        noindex: true,
        title: 'Sign In | Dotabod',
      }}
    >
      {page}
    </HomepageShell>
  )
}

export const getServerSideProps: GetServerSideProps = async ({ req, res }) => {
  const session = await getServerSession(req, res, authOptions)
  if (session) {
    return { redirect: { destination: '/dashboard', permanent: false } }
  }
  return { props: { session: null } }
}

export default Login
