'use client'

import { Button, Typography } from 'antd'
import { signIn } from 'next-auth/react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useEffectEvent, useState, useTransition } from 'react'

import { Container } from '@/components/container'
import { chatBotScopes } from '@/lib/auth-scopes'

const REDIRECT_SECONDS = 6

const LoginCountdown = () => {
  const router = useRouter()
  const [countdown, setCountdown] = useState(REDIRECT_SECONDS)
  const redirect = useEffectEvent(() => {
    router.push('/login')
  })

  useEffect(() => {
    let remaining = REDIRECT_SECONDS
    const timer = setInterval(() => {
      remaining -= 1
      setCountdown(remaining)
      if (remaining === 0) {
        clearInterval(timer)
        redirect()
      }
    }, 1000)

    return () => {
      clearInterval(timer)
    }
  }, [])

  return (
    <Typography.Paragraph style={{ color: 'var(--color-dark-300)', fontSize: '1rem' }}>
      Redirecting to the streamer login page in {countdown} seconds...
    </Typography.Paragraph>
  )
}

const LoginAsBotPage = () => {
  const [isLoading, startSignIn] = useTransition()

  const handleSignIn = () => {
    startSignIn(async () => {
      await signIn('twitch', { callbackUrl: '/dashboard' }, { scope: chatBotScopes })
    })
  }

  return (
    <Container>
      <div
        style={{ alignItems: 'center', display: 'flex', height: '100%', justifyContent: 'center' }}
      >
        <div style={{ maxWidth: '32rem', width: '100%' }}>
          <div style={{ marginBottom: '2rem', textAlign: 'center' }}>
            <Typography.Title level={2}>Sign in as a chat bot</Typography.Title>
            <Typography.Paragraph style={{ color: 'var(--color-dark-300)', fontSize: '1.125rem' }}>
              You probably want to sign in as a streamer,{' '}
              <Link href='/login' prefetch={false}>
                <strong>login here</strong>
              </Link>
            </Typography.Paragraph>
            {!isLoading && <LoginCountdown />}
          </div>
          <div>
            Actually a chat bot?{' '}
            <Button loading={isLoading} onClick={handleSignIn}>
              login here
            </Button>
          </div>
        </div>
      </div>
    </Container>
  )
}

export default LoginAsBotPage
