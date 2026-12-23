import { CheckCircleOutlined, DeleteOutlined, StarFilled, StarOutlined } from '@ant-design/icons'
import { captureException } from '@sentry/nextjs'
import {
  Alert,
  App,
  Avatar,
  Button,
  Divider,
  List,
  Modal,
  Skeleton,
  Space,
  Tag,
  Typography,
} from 'antd'
import { signIn, useSession } from 'next-auth/react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/router'
import type { NextRouter } from 'next/router'
import { useEffect, useEffectEvent, useRef, useState, useTransition } from 'react'
import type { ReactElement } from 'react'
import useSWR, { SWRConfig, useSWRConfig } from 'swr'
import { z } from 'zod'

import { Container } from '@/components/container'
import HomepageShell from '@/components/Homepage/homepage-shell'
import TwitchChat from '@/components/twitch-chat'
import { chatVerifyScopes } from '@/lib/auth-scopes'
import { getRankTitle } from '@/lib/ranks'
import { reportActionError } from '@/lib/report-error'
import { SETTINGS_SWR_OPTIONS } from '@/lib/settings-swr'
import { useTrack } from '@/lib/track'
import type { NextPageWithLayout } from '@/pages/_app'
import { Card } from '@/ui/card'

const { Title, Text } = Typography

const linkedAccount = z.object({
  isPrimary: z.boolean(),
  name: z.string().nullable(),
  steam32Id: z.string().regex(/^[1-9]\d*$/u),
})
type LinkedAccount = z.infer<typeof linkedAccount>
const accountsResponse = z.discriminatedUnion('linked', [
  z.object({ accounts: z.array(linkedAccount), linked: z.literal(true) }),
  z.object({ linked: z.literal(false) }),
])

const profileResponse = z.object({
  profile: z.object({
    leaderboard_rank: z.number().nullish(),
    profile: z
      .object({ avatar: z.string().nullish(), personaname: z.string().nullish() })
      .nullish(),
    rank_tier: z.number().nullish(),
  }),
})
type PlayerProfile = z.infer<typeof profileResponse>['profile']
const verificationResponse = z.object({ steam32Id: linkedAccount.shape.steam32Id })

const postSteam = async (path: string, data: NextRouter['query'] | { steam32Id: number }) => {
  const response = await fetch(`/api/steam/${path}`, {
    body: JSON.stringify(data),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  })
  if (!response.ok) {
    throw new Error(`Steam ${path} failed (${response.status})`)
  }
  return response
}

const getLinkedAccounts = async (url: string) => {
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error('Failed to fetch linked Steam accounts')
  }
  const data = accountsResponse.parse(await response.json())
  return data.linked ? data.accounts : []
}

const updatePlayerProfile = async (steam32Id: string) => {
  const response = await postSteam('update-profile-data', { steam32Id: Number(steam32Id) })
  return profileResponse.parse(await response.json()).profile
}

const validateSteam = async (query: NextRouter['query']) => {
  // Steam may sign additional fields. Send the complete callback to the server.
  const response = await postSteam('validate-auth', query)
  return verificationResponse.parse(await response.json()).steam32Id
}

const signInForVerification = async () => {
  try {
    await signIn('twitch', { callbackUrl: '/verify', redirect: false }, { scope: chatVerifyScopes })
  } catch (error) {
    captureException(error)
    console.error(error)
  }
}

const StreamerLogin = () => {
  const [pending, startSignIn] = useTransition()
  const login = () => {
    startSignIn(async () => {
      await signIn('twitch', { callbackUrl: '/dashboard', redirect: true })
    })
  }
  return (
    <span>
      You don&apos;t have access to the Streamer dashboard.{' '}
      <Button loading={pending} onClick={login}>
        Click here to login
      </Button>{' '}
      if you want to login as a streamer.
    </span>
  )
}

interface SteamVerification {
  userId: string
  request: Promise<string>
}

const useSteamVerification = (router: NextRouter, userId: string | undefined) => {
  const { notification } = App.useApp()
  const track = useTrack()
  const pending = useRef(new Map<string, SteamVerification>())
  const [processed, setProcessed] = useState<ReadonlySet<string>>(() => new Set())
  const signature =
    router.isReady && Boolean(router.query['openid.ns'])
      ? JSON.stringify(router.query['openid.sig'] ?? router.query['openid.response_nonce'] ?? '')
      : null
  const verifying = signature !== null && !processed.has(signature)

  const verify = useEffectEvent(async () => await validateSteam(router.query))
  const clearCallback = useEffectEvent(async () => {
    try {
      await router.replace('/verify', undefined, { shallow: true })
    } catch (error) {
      captureException(error)
    }
  })
  const report = useEffectEvent((steam32Id: string | null) => {
    if (steam32Id === null) {
      notification.error({ title: 'Could not verify your Steam account. Try again.' })
      track('steam_verification_error')
    } else {
      notification.success({ title: 'Steam account linked' })
      track('steam_verification_success', { steam32Id })
    }
  })

  useEffect(() => {
    let active = true
    const complete = async () => {
      if (signature === null || !verifying || userId === undefined) {
        return
      }

      // Validation links the account. Reuse the in-flight result across effect
      // replays, but discard its UI work if the callback or session changes.
      let attempt = pending.current.get(signature)
      if (!attempt) {
        attempt = { request: verify(), userId }
        pending.current.set(signature, attempt)
      }
      let steam32Id: string | null = null
      try {
        if (attempt.userId === userId) {
          steam32Id = await attempt.request
        }
      } catch (error) {
        if (active) {
          captureException(error)
        }
      }
      if (active) {
        // A canceled shallow navigation must not leave the page stuck or
        // cause a second validation. The account list mounts just once.
        pending.current.delete(signature)
        setProcessed((previous) => new Set(previous).add(signature))
        void clearCallback()
        if (attempt.userId === userId) {
          report(steam32Id)
        }
      }
    }
    void complete()
    return () => {
      active = false
    }
  }, [signature, userId, verifying])

  return verifying
}

const STEAM_OPEN_ID_URL = 'https://steamcommunity.com/openid/login'
// These are the exact OpenID 2.0 identifiers that Steam expects over HTTPS.
const OPEN_ID_VERSION = '2.0'
const OPEN_ID_NAMESPACE = `http://specs.openid.net/auth/${OPEN_ID_VERSION}`
const OPEN_ID_SELECT = `${OPEN_ID_NAMESPACE}/identifier_select`

const LinkSteam = ({ another, disabled }: { another: boolean; disabled: boolean }) => {
  const track = useTrack()
  const [redirecting, setRedirecting] = useState(false)
  const login = () => {
    setRedirecting(true)
    track('steam_auth_started')
    const params = new URLSearchParams({
      'openid.claimed_id': OPEN_ID_SELECT,
      'openid.identity': OPEN_ID_SELECT,
      'openid.mode': 'checkid_setup',
      'openid.ns': OPEN_ID_NAMESPACE,
      'openid.realm': window.location.origin,
      'openid.return_to': `${window.location.origin}/verify`,
    })
    window.location.href = `${STEAM_OPEN_ID_URL}?${params.toString()}`
  }
  return (
    <Button
      type={another ? 'default' : 'primary'}
      size='large'
      onClick={login}
      icon={another ? <span className='me-1'>+</span> : undefined}
      loading={redirecting}
      disabled={disabled || redirecting}
    >
      {another ? 'Link Another Account' : 'Authenticate with Steam'}
    </Button>
  )
}

const AccountRank = ({ profile, loading }: { profile?: PlayerProfile; loading: boolean }) => {
  if (loading) {
    return <Skeleton.Avatar active size={56} />
  }
  const tier = profile?.rank_tier ?? 0
  if (tier <= 0) {
    return <Text type='secondary'>Uncalibrated</Text>
  }
  const rank = profile?.leaderboard_rank ?? 0
  return (
    <Space align='center'>
      <Image
        src={`/images/ranks/${Math.min(tier, 80)}.png`}
        alt='Rank Medal'
        width={48}
        height={48}
        unoptimized
      />
      <div className='flex flex-col gap-2'>
        <Text strong>
          {getRankTitle(tier)}
          {rank > 0 && ` #${rank}`}
        </Text>
        {rank > 0 && <Tag color='gold'>Leaderboard</Tag>}
      </div>
    </Space>
  )
}

const SET_PRIMARY = 'set-primary-account'
const UNLINK = 'unlink-account'
type SteamAction = typeof SET_PRIMARY | typeof UNLINK

interface PendingAction {
  action: SteamAction
  steam32Id: string
}

interface AccountRowProps {
  account: LinkedAccount
  reportProfile: (profile: PlayerProfile) => void
  pending: PendingAction | null
  setPrimary: (id: string) => void
  confirmUnlink: (account: LinkedAccount) => void
}

const AccountRow = ({
  account,
  pending,
  setPrimary,
  confirmUnlink,
  reportProfile,
}: AccountRowProps) => {
  const { steam32Id, isPrimary } = account
  const { data, isLoading } = useSWR(steam32Id, updatePlayerProfile, { onSuccess: reportProfile })
  const active = pending?.steam32Id === steam32Id ? pending.action : null
  return (
    <List.Item
      actions={[
        !isPrimary && (
          <Button
            key='set-primary'
            type='text'
            icon={<StarOutlined />}
            onClick={() => {
              setPrimary(steam32Id)
            }}
            loading={active === SET_PRIMARY}
            disabled={pending !== null}
            title='Set as primary account'
          >
            Set as Primary
          </Button>
        ),
        <Button
          key='unlink'
          type='text'
          danger
          icon={<DeleteOutlined />}
          onClick={() => {
            confirmUnlink(account)
          }}
          loading={active === UNLINK}
          disabled={pending !== null}
          title='Unlink this account'
        >
          Unlink
        </Button>,
      ]}
    >
      <List.Item.Meta
        avatar={
          <div className='flex items-center'>
            {isPrimary && <StarFilled style={{ color: 'gold', marginInlineEnd: '8px' }} />}
            <Avatar src={data?.profile?.avatar ?? undefined} size='large' />
          </div>
        }
        title={
          <div className='flex flex-wrap items-center gap-2'>
            <Text strong>{account.name ?? data?.profile?.personaname ?? 'Unknown Player'}</Text>
            {isPrimary && <Tag color='gold'>Primary</Tag>}
            <Tag color='blue' icon={<CheckCircleOutlined />}>
              Verified
            </Tag>
          </div>
        }
        description={<>Steam ID: {steam32Id}</>}
      />
      <AccountRank profile={data} loading={isLoading} />
    </List.Item>
  )
}

const RankPreview = ({
  name,
  steam32Id,
  reportProfile,
}: {
  name: string
  steam32Id?: string
  reportProfile: (profile: PlayerProfile) => void
}) => {
  const { data } = useSWR(steam32Id ?? null, updatePlayerProfile, { onSuccess: reportProfile })
  const response =
    steam32Id === undefined
      ? `@${name}'s rank is unknown. Become Dotabod verified to get your rank!`
      : `@${name} is ${getRankTitle(data?.rank_tier ?? 0)}`
  return <TwitchChat command={`!rank ${name}`} responses={[response]} />
}

const AccountsLoading = () => (
  <Card className='w-full shadow-sm'>
    <Skeleton active avatar paragraph={{ rows: 4 }} />
  </Card>
)

const SteamAccounts = ({ name }: { name: string }) => {
  const { notification } = App.useApp()
  const track = useTrack()
  const { mutate: mutateProfile } = useSWRConfig()
  const {
    data: accounts,
    isLoading,
    mutate,
  } = useSWR('/api/steam/get-linked-account', getLinkedAccounts)
  const [pending, setPending] = useState<PendingAction | null>(null)
  const [accountToUnlink, setAccountToUnlink] = useState<LinkedAccount | null>(null)
  const active = useRef(false)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])

  const reportProfile = (profile: PlayerProfile) => {
    if (active.current) {
      track('player_profile_fetched', {
        has_leaderboard_rank: Boolean(profile.leaderboard_rank),
        rank_tier: profile.rank_tier,
      })
    }
  }

  const changeAccount = async (action: SteamAction, steam32Id: string) => {
    if (pending !== null) {
      return
    }
    setPending({ action, steam32Id })
    const unlink = action === UNLINK
    try {
      await postSteam(action, { steam32Id })
      if (!active.current) {
        return
      }
      if (unlink) {
        // Discard a pending profile response, including its analytics event.
        await mutateProfile(steam32Id, undefined, { revalidate: false })
      }
      // Unlink already selects a replacement primary on the server. Only
      // re-read the list when that choice matters. Profile data stays cached.
      await mutate(
        (current) =>
          unlink
            ? current?.filter((account) => account.steam32Id !== steam32Id)
            : current?.map((account) => {
                const isPrimary = account.steam32Id === steam32Id
                return isPrimary === account.isPrimary ? account : { ...account, isPrimary }
              }),
        { revalidate: unlink && accountToUnlink?.isPrimary === true },
      )
      if (active.current) {
        notification.success({
          title: unlink ? 'Steam account unlinked' : 'Primary Steam account updated',
        })
      }
    } catch (error) {
      if (!active.current) {
        return
      }
      reportActionError('Could not update the Steam account', error)
      notification.error({
        title: unlink
          ? 'Could not unlink the Steam account. Try again.'
          : 'Could not update the primary account. Try again.',
      })
    }
    if (active.current) {
      setPending(null)
      setAccountToUnlink(null)
    }
  }

  if (isLoading) {
    return <AccountsLoading />
  }
  if (!accounts) {
    return (
      <Alert
        type='error'
        title='Could not load linked Steam accounts.'
        action={
          <Button
            onClick={() => {
              void mutate()
            }}
          >
            Try again
          </Button>
        }
      />
    )
  }

  const linked = accounts.length > 0
  const primary = accounts.find((account) => account.isPrimary) ?? accounts[0]
  const unlinking = pending?.action === UNLINK
  const setPrimary = (id: string) => {
    void changeAccount(SET_PRIMARY, id)
  }
  const unlink = () => {
    if (accountToUnlink !== null) {
      void changeAccount(UNLINK, accountToUnlink.steam32Id)
    }
  }

  return (
    <>
      {linked && (
        <Alert type='success' title="You're Dotabod Verified!" showIcon className='mb-4!' />
      )}
      <Card
        title='Steam Authentication'
        className='w-full shadow-sm transition-shadow hover:shadow-md'
      >
        {!linked && <p>Link your Steam account to become Dotabod Verified.</p>}
        <RankPreview name={name} steam32Id={primary?.steam32Id} reportProfile={reportProfile} />
        {linked && (
          <>
            <Divider titlePlacement='left'>Linked Accounts</Divider>
            <List
              className='max-w-3xl'
              itemLayout='horizontal'
              dataSource={accounts}
              rowKey='steam32Id'
              renderItem={(account) => (
                <AccountRow
                  key={account.steam32Id}
                  account={account}
                  pending={pending}
                  reportProfile={reportProfile}
                  setPrimary={setPrimary}
                  confirmUnlink={setAccountToUnlink}
                />
              )}
            />
          </>
        )}
        <div
          className={
            linked
              ? 'mt-6 flex flex-wrap items-center justify-between gap-3'
              : 'mt-4 flex flex-col gap-4'
          }
        >
          <LinkSteam another={linked} disabled={pending !== null} />
          {linked && (
            <Link href='/dashboard' prefetch={false}>
              <Button type='primary' size='large' className='px-8'>
                Go to Streamer&apos;s Dashboard
              </Button>
            </Link>
          )}
        </div>
      </Card>
      <Modal
        title='Unlink Steam account?'
        open={accountToUnlink !== null}
        onOk={unlink}
        onCancel={() => {
          if (!unlinking) {
            setAccountToUnlink(null)
          }
        }}
        okText='Unlink'
        cancelText='Cancel'
        okButtonProps={{ danger: true, disabled: unlinking, loading: unlinking }}
        cancelButtonProps={{ disabled: unlinking }}
      >
        {accountToUnlink?.isPrimary === true && (
          <Alert
            type='warning'
            title='This is your primary account'
            description='Unlinking your primary account will make another account primary if available.'
            className='mt-4'
          />
        )}
      </Modal>
    </>
  )
}

// Profile lookups persist MMR. Share a single result per ID between the row
// and chat preview, with no background POSTs or data shared across sessions.
const steamCache = {
  ...SETTINGS_SWR_OPTIONS,
  provider: () => new Map(),
  shouldRetryOnError: false,
}

const VerifyPage: NextPageWithLayout = () => {
  const { data: session, status } = useSession()
  const router = useRouter()
  const { notification } = App.useApp()
  const user = status === 'authenticated' ? session.user : undefined
  // Impersonated session IDs are freshly encoded on every session read.
  const userId = user?.isImpersonating === true ? `impersonate:${user.twitchId}` : user?.id
  const verifying = useSteamVerification(router, userId)
  const signedOut = status === 'unauthenticated'
  const chatterError = router.asPath.toLowerCase().includes('error=chatter')
  const previous = useRef({ chatterError: false, signedOut: false })

  useEffect(() => {
    if (signedOut && !previous.current.signedOut) {
      void signInForVerification()
    }
    if (chatterError && !previous.current.chatterError) {
      notification.error({
        description: <StreamerLogin />,
        duration: 0,
        key: 'chatter-error',
        title: 'Login error',
      })
    }
    previous.current = { chatterError, signedOut }
  }, [chatterError, notification, signedOut])

  if (!user || !router.isReady) {
    return (
      <Container>
        <div className='flex min-h-[60dvh] flex-col'>
          <Skeleton.Avatar active size={80} />
          <Skeleton.Input active style={{ marginTop: 16, width: 200 }} />
        </div>
      </Container>
    )
  }

  return (
    <Container>
      <div className='flex min-h-[60dvh] flex-col'>
        <Title level={2} className='mb-6'>
          Get Dotabod Verified
        </Title>
        {verifying ? (
          <AccountsLoading />
        ) : (
          <SWRConfig key={userId} value={steamCache}>
            <SteamAccounts name={user.name} />
          </SWRConfig>
        )}
      </div>
    </Container>
  )
}

VerifyPage.getLayout = function getLayout(page: ReactElement) {
  return (
    <HomepageShell
      seo={{
        description:
          'Verify your Twitch and Steam accounts to become Dotabod Verified and share your rank in chat!',
        noindex: true,
        title: 'Get verified | Dotabod',
      }}
    >
      {page}
    </HomepageShell>
  )
}

export default VerifyPage
