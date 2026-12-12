import { CopyButton } from '@mantine/core'
import { Alert, Button, Spin, Tabs, Tooltip } from 'antd'
import { clsx } from 'clsx'
import { ExternalLinkIcon, ShieldCheck, Smile, Trophy } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/router'
import useSWR from 'swr'

import { TierBadge } from '@/components/Dashboard/Features/tier-badge'
import { useFeatureAccess } from '@/hooks/use-subscription'
import { Settings } from '@/lib/default-settings'
import { fetcher } from '@/lib/fetcher'
import { useSetupModStatus } from '@/lib/hooks/use-setup-mod-status'
import {
  SETTINGS_SWR_OPTIONS,
  useUpdateAccount,
  useUpdateSetting,
} from '@/lib/hooks/use-update-setting'
import { useTrack } from '@/lib/track'
import { Card } from '@/ui/card'

import MmrForm from './Features/mmr-form'
import type { SevenTvEmote, SevenTvUser } from './use-seven-tv-setup'
import { useSevenTvSetup } from './use-seven-tv-setup'

const SevenTVBaseEmoteURL = (id: string) => `https://cdn.7tv.app/emote/${id}/2x.webp`

export const emotesRequired = [
  { id: '01G4FZG870000487MWX9F93YF7', label: 'HECANT' },
  { id: '01EZPFKAH8000FNWX000ADZW5H', label: 'Okayeg' },
  { id: '01H07F15D00002ETD2HQRT8J3Z', label: 'Happi' },
  { id: '01F6ASPNM00009TPCEMWQTT4XX', label: 'Madge' },
  { id: '01F6P05NWG0003BH8AEY96655D', label: 'POGGIES' },
  { id: '01F010F9GR0007E4VV006YKSKN', label: 'PepeLaugh' },
  { id: '01FSF14EM00007E5TN8YT2AJCS', label: 'ICANT' },
  { id: '01F031CCA80001TJB3006SVBHS', label: 'BASED' },
  { id: '01FAK9C8MR0004HKF2ZK1YPQ5A', label: 'Chatting' },
  { id: '01G0KP1N5R000167A5H0K2MX85', label: 'massivePIDAS' },
  { id: '01FHNBZRW8000C3ZWT2Z63JS92', label: 'Sadge' },
  { id: '01F9FS6EEG0006XXD6DX0K9Y04', label: 'EZ' },
  { id: '01F6NE9AER000CKKT9BSDYGT0J', label: 'Clap' },
  { id: '01F96A83PG0007ECJ7AZB0NR4S', label: 'peepoGamble' },
  { id: '01F6QWHR20000EB9BSAR8G1DKZ', label: 'PauseChamp' },
]

const EmoteList: React.FC<{
  emotes: SevenTvEmote[]
  user: SevenTvUser | null
}> = ({ emotes, user }) => {
  const addedNames = new Set(emotes.map(({ name }) => name))
  return (
    <ul className='m-0! flex list-none flex-wrap gap-2 p-0!'>
      {emotesRequired
        .toSorted((a, b) => Number(addedNames.has(a.label)) - Number(addedNames.has(b.label)))
        .map(({ id, label }) => {
          const added = user?.hasDotabodEmoteSet ?? addedNames.has(label)
          return (
            <li key={id}>
              <Tooltip title={label}>
                <Link
                  href={`https://7tv.app/emotes/${id}`}
                  target='_blank'
                  rel='noreferrer'
                  className='group block rounded-lg border border-white/8 bg-gray-950/50 p-2 transition-colors hover:border-purple-400'
                >
                  <Image
                    className={clsx(
                      'size-9 object-contain',
                      !added && 'grayscale group-hover:grayscale-0',
                    )}
                    height={60}
                    width={60}
                    src={SevenTVBaseEmoteURL(id)}
                    alt={label}
                  />
                </Link>
              </Tooltip>
            </li>
          )
        })}
    </ul>
  )
}

const EmoteSetupStatus = ({
  error,
  hasEmoteSet,
}: {
  error: Error | undefined
  hasEmoteSet: boolean
}) => {
  if (error !== undefined) {
    return (
      <div className='m-4'>
        <Alert
          message='There was an error adding the emotes to your 7TV account. Check back again later, or add the emotes manually.'
          type='error'
          showIcon
        />
      </div>
    )
  }
  if (hasEmoteSet) {
    return <div>All required emotes have been added to your channel!</div>
  }
  return (
    <div className='flex flex-row gap-4'>
      <Spin size='small' spinning={true} />
      <p>
        Dotabod will automatically add the following emotes after the previous steps are completed.
      </p>
    </div>
  )
}

interface SevenTvTabsProps {
  activeKey: string
  emotes: SevenTvEmote[]
  loading: boolean
  onChange: (key: 'auto' | 'manual') => void
  track: ReturnType<typeof useTrack>
  updateEmoteSetError: Error | undefined
  user: SevenTvUser | null
}

const SevenTvTabs = ({
  activeKey,
  emotes,
  loading,
  onChange,
  track,
  updateEmoteSetError,
  user,
}: SevenTvTabsProps) => (
  <Tabs
    defaultActiveKey={activeKey}
    activeKey={activeKey}
    destroyOnHidden
    onTabClick={(key) => {
      track('chatbot/change_7tv_tab', { tab: key })
    }}
    onChange={(key) => {
      if (key === 'auto' || key === 'manual') {
        onChange(key)
      }
    }}
    items={[
      {
        children: (
          <div className='space-y-4 text-gray-300'>
            <ol className='list-decimal space-y-3 pl-5 marker:text-gray-400'>
              <li>
                {loading ? <Spin size='small' /> : null}
                {user ? (
                  'Your 7TV account is linked to Twitch.'
                ) : (
                  <a
                    href='https://7tv.app/'
                    className='text-purple-300! hover:underline'
                    target='_blank'
                    rel='noreferrer'
                    onClick={() => {
                      track('7TV Register')
                    }}
                  >
                    Sign in to 7TV with Twitch <ExternalLinkIcon className='inline' size={14} />
                  </a>
                )}
              </li>
              <li>
                {user?.hasDotabodEditor ? (
                  'Dotabod is an editor on your 7TV account.'
                ) : (
                  <>
                    <a
                      className='text-purple-300! hover:underline'
                      href='https://7tv.app/settings/editors'
                      target='_blank'
                      rel='noreferrer'
                      onClick={() => {
                        track('7TV Add Editor')
                      }}
                    >
                      Add Dotabod as a 7TV editor <ExternalLinkIcon className='inline' size={14} />
                    </a>
                    <p className='mt-1'>
                      Give Dotabod admin access to emote sets so it can create and update them.
                    </p>
                  </>
                )}
              </li>
              <li>
                <EmoteSetupStatus
                  error={updateEmoteSetError}
                  hasEmoteSet={user?.hasDotabodEmoteSet ?? false}
                />
              </li>
            </ol>
            <EmoteList emotes={emotes} user={user} />
          </div>
        ),
        key: 'auto',
        label: (
          <span>
            Automatic <TierBadge feature='auto7TV' />
          </span>
        ),
      },
      {
        children: (
          <div>
            <p className='mb-4 text-gray-300'>
              Sign in to 7TV with Twitch. Open each emote below and choose “Add to…” to add it to
              your channel.
            </p>
            <EmoteList emotes={emotes} user={user} />
          </div>
        ),
        key: 'manual',
        label: 'Manual',
      },
    ]}
  />
)

const setupMethod = (query: string | string[] | undefined, canAutomate: boolean) => {
  if (query === 'auto' || query === 'manual') {
    return query
  }
  return canAutomate ? 'auto' : 'manual'
}

const ChatBot = () => {
  const { data: accountData } = useUpdateAccount()
  const track = useTrack()
  const { hasAccess: hasAutoModeratorAccess } = useFeatureAccess('autoModerator')
  // Pro: fire-and-forget the POST that adds dotabod as a moderator. We don't read its
  // Result anymore — current mod state comes from useSetupModStatus below — but the
  // POST still needs to run so the auto-mod action happens for Pro users.
  useSWR(hasAutoModeratorAccess ? '/api/make-dotabod-mod' : null, fetcher, SETTINGS_SWR_OPTIONS)
  const { data: modStatus } = useSetupModStatus()
  const { emotes, loading, updateEmoteSetError, user } = useSevenTvSetup(emotesRequired)
  const router = useRouter()
  const { modType, sevenTvType } = router.query
  const { hasAccess: canAddEmotes } = useFeatureAccess('auto7TV')

  const updateUrlWithModType = (newType: 'auto' | 'manual') => {
    void router.replace(
      {
        pathname: router.pathname,
        query: { ...router.query, modType: newType },
      },
      undefined,
      { shallow: true },
    )
  }

  const updateUrlWith7TVType = (newType: 'auto' | 'manual') => {
    void router.replace(
      {
        pathname: router.pathname,
        query: { ...router.query, sevenTvType: newType },
      },
      undefined,
      { shallow: true },
    )
  }

  const { data: mmr } = useUpdateSetting(Settings.mmr)
  const accountsWithMmr = accountData?.accounts as { mmr: number }[] | undefined

  const accountCount = accountData?.accounts?.length ?? 0
  const stepOneComplete =
    accountCount > 0 ? (accountsWithMmr?.filter((a) => a.mmr > 0).length ?? 0) > 0 : mmr
  const stepModComplete = Boolean(modStatus?.modded)
  return (
    <section
      aria-label='Twitch setup'
      className='grid gap-4 @4xl:grid-cols-[2fr_3fr] [&_h2]:m-0! [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2.5 [&_h2]:text-lg [&_h2]:font-semibold! [&_h2]:tracking-tight [&_h2]:text-gray-100'
    >
      <Card>
        <h2>
          <Trophy aria-hidden size={19} className='text-purple-300' /> Matchmaking rating
        </h2>
        {stepOneComplete ? (
          <div className='mt-4 flex flex-wrap items-center gap-3 text-sm text-gray-300'>
            MMR saved
            <Link
              className='text-purple-300! hover:underline'
              href='/dashboard/features'
              onClick={() => {
                track('chatbot/change_mmr')
              }}
            >
              Change MMR
            </Link>
          </div>
        ) : (
          <>
            <p className='mt-2! mb-0! text-sm text-gray-300'>You can change your MMR later.</p>
            <MmrForm hideText={true} />
          </>
        )}
      </Card>
      <Card>
        <h2>
          <ShieldCheck aria-hidden size={20} className='text-purple-300' /> Twitch moderator access
        </h2>
        {stepModComplete ? (
          <p className='mt-4! text-sm text-emerald-300'>Dotabod is a moderator in your channel.</p>
        ) : (
          <Tabs
            activeKey={setupMethod(modType, hasAutoModeratorAccess)}
            destroyOnHidden
            onTabClick={(key) => {
              track('chatbot/change_mod_tab', { tab: key })
            }}
            onChange={(key) => {
              if (key === 'auto' || key === 'manual') {
                updateUrlWithModType(key)
              }
            }}
            items={[
              {
                children: (
                  <p className='text-sm text-gray-300'>
                    {hasAutoModeratorAccess
                      ? 'Dotabod is checking moderator access. You can also grant access manually.'
                      : 'Pro adds Dotabod as a moderator automatically. Choose Manual to set it up for free.'}
                  </p>
                ),
                key: 'auto',
                label: (
                  <span>
                    Automatic <TierBadge feature='autoModerator' />
                  </span>
                ),
              },
              {
                children: (
                  <div className='flex flex-col items-start gap-3'>
                    <p className='mb-0! text-sm text-gray-300'>
                      Send this command in your Twitch chat to let Dotabod moderate.
                    </p>
                    <CopyButton value='/mod dotabod'>
                      {({ copy, copied }) => (
                        <Button
                          size='large'
                          className='w-full justify-between! border-white/10! bg-gray-950/60! hover:border-purple-400!'
                          onClick={copy}
                        >
                          <code className='font-mono text-sm text-purple-200'>/mod dotabod</code>
                          <span className='border-l border-gray-600 pl-2 text-sm'>
                            {copied ? 'Copied' : 'Copy'}
                          </span>
                        </Button>
                      )}
                    </CopyButton>
                  </div>
                ),
                key: 'manual',
                label: 'Manual',
              },
            ]}
          />
        )}
      </Card>
      <Card className='@4xl:col-span-2'>
        <h2>
          <Smile aria-hidden size={20} className='text-purple-300' />
          7TV emotes{' '}
          <span className='text-sm font-normal tracking-normal text-gray-400'>Optional</span>
        </h2>
        <div className='text-sm text-gray-300'>
          <SevenTvTabs
            activeKey={setupMethod(sevenTvType, canAddEmotes)}
            emotes={emotes}
            loading={loading}
            onChange={updateUrlWith7TVType}
            track={track}
            updateEmoteSetError={updateEmoteSetError}
            user={user}
          />
        </div>
      </Card>
    </section>
  )
}

export default ChatBot
