import { captureException } from '@sentry/nextjs'
import { Button } from 'antd'
import { signIn } from 'next-auth/react'
import { useTransition } from 'react'
import type { ComponentProps, HTMLAttributes } from 'react'

export const TwitchIcon = ({ className, color }: { className: string; color: string }) => (
  <svg
    xmlns='http://www.w3.org/2000/svg'
    viewBox='0 0 48 48'
    width='48px'
    height='48px'
    className={className}
    aria-hidden='true'
    focusable='false'
    data-prefix='fab'
    data-icon='twitch'
  >
    <path fill='#FFF' d='M12 32L12 8 39 8 39 26 33 32 24 32 18 38 18 32z' />
    <path
      fill={color}
      d='M9,5l-3,7.123V38h9v5h5l5-5h7l10-10V5H9z M38,26l-5,5h-9l-5,5v-5h-6V9h25V26z'
    />
    <path fill={color} d='M32 25h-5V15h5V25zM24 25h-5V15h5V25z' />
  </svg>
)

export const TwitchSignInButton = (props: ComponentProps<typeof Button>) => {
  const [loading, startSignIn] = useTransition()

  const handleSignIn = () => {
    const params = new URLSearchParams(window.location.search)
    const callbackUrl = params.get('from') ?? params.get('callbackUrl') ?? '/dashboard'
    startSignIn(async () => {
      try {
        await signIn('twitch', { callbackUrl, redirect: false })
      } catch (error) {
        captureException(error)
      }
    })
  }

  return <Button loading={loading} onClick={handleSignIn} {...props} />
}

export const UserAuthForm = (props: HTMLAttributes<HTMLDivElement>) => (
  <div {...props}>
    <TwitchSignInButton block size='large'>
      <span className='space-x-2'>
        <TwitchIcon className='inline h-5 w-5' color='#8E24AA' />
        <span>Sign in with Twitch</span>
      </span>
    </TwitchSignInButton>
  </div>
)
