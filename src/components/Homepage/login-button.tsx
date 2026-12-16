import * as Sentry from '@sentry/nextjs'
import { Button } from 'antd'
import { clsx } from 'clsx'
import { signIn, useSession } from 'next-auth/react'
import { useSearchParams } from 'next/navigation'
import { useRouter } from 'next/router'
import type { ComponentProps } from 'react'
import { lazy, Suspense, useState } from 'react'

const UserAccountNav = lazy(async () => {
  const account = await import('../user-account-nav')
  return { default: account.UserAccountNav }
})

interface LoginButtonProps extends ComponentProps<typeof Button> {
  className?: string
}

export const LoginButton = ({ className, ...props }: LoginButtonProps) => {
  const searchParams = useSearchParams()
  const user = useSession()?.data?.user
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  if (user) {
    return (
      <Suspense fallback={<span aria-hidden className={clsx('block h-10 w-32', className)} />}>
        <UserAccountNav className={className} />
      </Suspense>
    )
  }

  return (
    <Button
      className={clsx(
        'h-10! gap-1! rounded-lg! border-white/15! bg-white/5! font-medium! text-white! shadow-none! hover:border-purple-400! hover:bg-purple-400/10!',
        className,
      )}
      loading={loading}
      onClick={async () => {
        setLoading(true)
        return user
          ? router.push('/dashboard')
          : signIn('twitch', {
              callbackUrl:
                searchParams?.get('from') ?? searchParams?.get('callbackUrl') ?? '/dashboard',
              redirect: false,
            })
              .then((e) => {
                console.log(e)
              })
              .catch((error) => {
                Sentry.captureException(error)
                console.log(error)
              })
              .finally(() => {
                setLoading(false)
              })
      }}
      {...props}
    >
      <span>
        <svg
          xmlns='http://www.w3.org/2000/svg'
          viewBox='0 0 48 48'
          width='48px'
          height='48px'
          className='me-1 inline size-5'
          aria-hidden='true'
          focusable='false'
          data-prefix='fab'
          data-icon='twitch'
          role='img'
        >
          <path fill='#FFF' d='M12 32L12 8 39 8 39 26 33 32 24 32 18 38 18 32z' />
          <path
            fill='#a677ff'
            d='M9,5l-3,7.123V38h9v5h5l5-5h7l10-10V5H9z M38,26l-5,5h-9l-5,5v-5h-6V9h25V26z'
          />
          <path fill='#a677ff' d='M32 25h-5V15h5V25zM24 25h-5V15h5V25z' />
        </svg>
      </span>
      <span>Log in with Twitch</span>
    </Button>
  )
}
