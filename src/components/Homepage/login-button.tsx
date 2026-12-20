import { clsx } from 'clsx'
import { useSession } from 'next-auth/react'
import { lazy, Suspense } from 'react'
import type { ComponentProps } from 'react'

import { TwitchIcon, TwitchSignInButton } from './auth-form'

const UserButton = lazy(async () => {
  const account = await import('../user-account-nav')
  return { default: account.UserButton }
})

export const LoginButton = ({ className, ...props }: ComponentProps<typeof TwitchSignInButton>) => {
  const user = useSession().data?.user

  if (user) {
    return (
      <Suspense fallback={<span aria-hidden className={clsx('block h-10 w-32', className)} />}>
        <UserButton user={user} className={className} />
      </Suspense>
    )
  }

  return (
    <TwitchSignInButton
      className={clsx(
        'h-10! gap-1! rounded-lg! border-white/15! bg-white/5! font-medium! text-white! shadow-none! hover:border-purple-400! hover:bg-purple-400/10!',
        className,
      )}
      {...props}
    >
      <span>
        <TwitchIcon className='me-1 inline size-5' color='#a677ff' />
      </span>
      <span>Log in with Twitch</span>
    </TwitchSignInButton>
  )
}
