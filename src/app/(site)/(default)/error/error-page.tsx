'use client'

import { Button } from 'antd'
import Link from 'next/link'
import { useEffect } from 'react'

import { PAYPAL_AUTOPAY_URL } from '@/components/Billing/paypal-autopay'
import { useAccountData } from '@/lib/hooks/use-account-data'
import { useBillingPortal } from '@/lib/hooks/use-billing-portal'
import { useTrack } from '@/lib/track'

const messages = new Map([
  [
    'ACCOUNT_BANNED',
    'Your Dotabod account has been suspended. If you believe this is a mistake, contact support.',
  ],
  ['ACCESS_DENIED', 'You do not have permission to view this page.'],
  ['MODERATOR_ACCESS_DENIED', 'Only approved moderators for this streamer can access this page.'],
  [
    'MODERATOR_CHECK_FAILED',
    "We couldn't check with Twitch that you moderate this channel. Please try again in a few minutes.",
  ],
  [
    'TWITCH_SIGN_IN_REQUIRED',
    "Dotabod's Twitch connection for your account is out of date. Log out, sign in with Twitch again, then switch channels.",
  ],
  [
    'NOT_APPROVED',
    'Your account has not been approved to manage this stream. Contact the streamer to get approved.',
  ],
])

// The dashboard is closed to a suspended account, so its billing and data actions are here.
const SuspendedAccountActions = () => {
  const { handlePortalAccess, isLoading } = useBillingPortal()
  const { handleDeleteAccount, handleExportData, loading } = useAccountData()

  return (
    <section className='mt-10' aria-labelledby='account-actions'>
      <h2 id='account-actions' className='text-lg font-semibold'>
        Your billing and data
      </h2>
      <p className='mt-2 text-sm leading-6'>
        You can still manage or cancel your subscription, download your data, or delete your
        account.
      </p>
      <p className='mt-2 text-sm leading-6'>
        If you pay with PayPal, cancel from your{' '}
        <a href={PAYPAL_AUTOPAY_URL} target='_blank' rel='noopener noreferrer'>
          PayPal automatic payments
        </a>
        .
      </p>
      <div className='mt-4 flex flex-wrap gap-3'>
        <Button
          type='primary'
          loading={isLoading}
          onClick={() => {
            void handlePortalAccess()
          }}
        >
          Manage billing
        </Button>
        <Button
          loading={loading === 'export'}
          onClick={() => {
            void handleExportData()
          }}
        >
          Download my data
        </Button>
        <Button danger loading={loading === 'delete'} onClick={handleDeleteAccount}>
          Delete my account
        </Button>
      </div>
    </section>
  )
}

interface ErrorPageProps {
  code?: string
  showAccountActions?: boolean
}

const AuthErrorPage = ({ code, showAccountActions = false }: ErrorPageProps) => {
  const errorMessage =
    messages.get(code ?? '') ?? 'Something went wrong. Please try again or contact support.'
  const track = useTrack()

  useEffect(() => {
    if (code !== undefined) {
      track('auth_error', { error: errorMessage })
    }
  }, [track, errorMessage, code])

  return (
    <div
      className='grid grid-cols-1 grid-rows-[1fr_auto_1fr] lg:grid-cols-[max(50%,36rem)_1fr]'
      style={{
        minHeight: 'inherit',
      }}
    >
      <div className='mx-auto w-full max-w-7xl px-6 py-24 sm:py-32 lg:col-span-2 lg:col-start-1 lg:row-start-2 lg:px-8'>
        <div className='max-w-lg'>
          <h1 className='mt-4 text-3xl font-bold tracking-tight sm:text-5xl'>Error</h1>
          <p className='mt-6 text-base leading-7'>{errorMessage}</p>
          {showAccountActions && <SuspendedAccountActions />}
          <div className='mt-10'>
            <Link href='/' className='text-sm leading-7 font-semibold'>
              <span aria-hidden='true'>&larr;</span> Back to home
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}

export default AuthErrorPage
