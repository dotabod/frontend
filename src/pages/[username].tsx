import type { CosmeticLoadout } from '@prisma/client'
import { Empty, Input, Segmented, Tag, Tooltip } from 'antd'
import { CrownIcon, ExternalLinkIcon, SparklesIcon } from 'lucide-react'
import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import Image from 'next/image'
import Link from 'next/link'
import { useState } from 'react'
import type { ReactElement } from 'react'

import { Container } from '@/components/container'
import { hexA, rarityMeta, RarityChip, rarityTally } from '@/components/CosmeticSet'
import { heroArtwork, summarizeLoadout } from '@/components/CosmeticSet/loadouts'
import CommandDetail from '@/components/Dashboard/command-detail'
import PublicCommandCard from '@/components/Dashboard/Features/commands-card'
import { matchesCommand } from '@/components/Dashboard/matches-command'
import HomepageShell from '@/components/Homepage/homepage-shell'
import { ProfileMatchOverview } from '@/components/profile-match-overview'
import { ProfileAvatar, ProfileSectionNav } from '@/components/profile-section-nav'
import { normalizeProfileLogin } from '@/components/profile-sections'
import { ProfileWinLossCounter } from '@/components/profile-win-loss-counter'
import prisma from '@/lib/db'
import { serializeJsonLd } from '@/lib/json-ld'
import type { ProfileJsonLd } from '@/lib/json-ld'
import { buildHeroPerformance, buildMatchRows, loadMatchResults } from '@/lib/match-history'
import type { HeroPerformance, MatchHistoryRow } from '@/lib/match-history'
import { getValueOrDefault } from '@/lib/settings'
import { formatMonthYear } from '@/utils/format-date'
import { formatCount } from '@/utils/format-number'
import { getSubscription } from '@/utils/subscription'

const commands = Object.entries(CommandDetail)
const statusOptions = ['All', 'Enabled', 'Disabled']
const permissionOptions = ['All', 'Mods', 'Viewers']

const collectionHref = (login: string) => (login === '' ? '/streamers' : `/${login}/set`)

interface CollectionSummary {
  count: number
  // A few of the rarest heroes, for the fanned hand.
  cards: {
    heroId: number
    heroName: string
    heroImg: string | null
    bestRarity: string | null
  }[]
  // Trophy rarities across the whole collection, rarest first.
  tally: { rarity: string; count: number }[]
}

// The discovery hook on the main page: a held hand of the streamer's rarest hero cards
// that spreads on hover. One link into the collection (no nested anchors), so the cards
// stay purely presentational here.
const FannedHand = ({
  username,
  collection,
}: {
  username: string
  collection: CollectionSummary
}) => {
  const { cards } = collection
  const mid = (cards.length - 1) / 2
  return (
    <Link
      prefetch={false}
      href={collectionHref(username)}
      aria-label={`${collection.count} heroes collected, open collection`}
      className='group/fan mx-auto block w-full max-w-full self-center rounded-xl focus-visible:outline-2! focus-visible:outline-purple-400 lg:mx-0 lg:w-auto'
    >
      <div className='relative mx-auto h-36 w-[260px] [--k:1] group-hover/fan:[--k:1.32]'>
        {cards.map((c, i) => {
          const offset = i - mid
          const accent = rarityMeta(c.bestRarity)?.color ?? '#9146ff'
          return (
            <div
              key={c.heroId}
              className='absolute top-1 left-1/2 h-32 w-[88px] overflow-hidden rounded-xl border bg-gray-900 shadow-lg transition-transform duration-300 ease-out'
              style={{
                borderColor: hexA(accent, 0.55),
                transform: `translateX(calc(-50% + ${offset * 26}px * var(--k))) rotate(calc(${offset * 7}deg * var(--k)))`,
                zIndex: i,
              }}
            >
              {c.heroImg !== null && c.heroImg !== '' && (
                <Image
                  unoptimized
                  width={88}
                  height={128}
                  src={c.heroImg}
                  alt=''
                  aria-hidden
                  className='h-full w-full object-cover object-center'
                />
              )}
              <span
                aria-hidden
                className='absolute inset-0'
                style={{
                  background: `linear-gradient(180deg, transparent 45%, rgba(8,10,14,0.85))`,
                  boxShadow: `inset 0 0 0 1px ${hexA(accent, 0.35)}`,
                }}
              />
            </div>
          )
        })}
      </div>
      <div className='mt-4 text-center'>
        <p className='text-sm font-semibold text-white'>
          {collection.count} {collection.count === 1 ? 'hero' : 'heroes'} collected
        </p>
        {collection.tally.length > 0 && (
          <div className='mt-2 flex flex-wrap justify-center gap-1.5'>
            {collection.tally.map((t) => (
              <RarityChip key={t.rarity} rarity={t.rarity} count={t.count} />
            ))}
          </div>
        )}
        <span className='mt-2 inline-block text-sm font-medium text-purple-300 transition-colors group-hover/fan:text-purple-200'>
          Open collection →
        </span>
      </div>
    </Link>
  )
}

// The zero-state counterpart to FannedHand: faint ghost slots, an explicit "0 heroes
// collected", and a line on how the binder fills up. Keeps the feature discoverable for
// streamers who have not collected anything yet, and links into the (empty) collection.
const CollectionTeaser = ({ username, name }: { username: string; name: string }) => (
  <Link
    prefetch={false}
    href={collectionHref(username)}
    aria-label='0 heroes collected, learn how the collection works'
    className='group/fan mx-auto block w-full max-w-full self-center rounded-xl focus-visible:outline-2! focus-visible:outline-purple-400 lg:mx-0 lg:w-auto'
  >
    <div className='relative mx-auto h-36 w-[260px]'>
      {[0, 1, 2].map((i) => {
        const offset = i - 1
        return (
          <div
            key={i}
            className='absolute top-1 left-1/2 flex h-32 w-[88px] items-center justify-center rounded-xl border border-dashed border-white/15 bg-[#151927]/70 transition-transform duration-300 ease-out [--k:1] group-hover/fan:[--k:1.15]'
            style={{
              transform: `translateX(calc(-50% + ${offset * 26}px * var(--k))) rotate(calc(${offset * 7}deg * var(--k)))`,
              zIndex: i,
            }}
          >
            <SparklesIcon size={20} className='text-gray-500' aria-hidden />
          </div>
        )
      })}
    </div>
    <div className='mt-4 text-center'>
      <p className='text-sm font-semibold text-white'>0 heroes collected</p>
      <p className='mx-auto mt-1 max-w-[240px] text-xs leading-5 text-gray-400'>
        Heroes {name} plays on stream show up here.
      </p>
      <span className='mt-2 inline-block text-sm font-medium text-purple-300 transition-colors group-hover/fan:text-purple-200'>
        See how it works →
      </span>
    </div>
  </Link>
)

const FEATURED_COMMAND_KEYS = [
  'commandMmr',
  'commandWL',
  'commandHero',
  'commandNP',
  'commandLGS',
  'commandBuilds',
  'commandProfile',
  'commandDotabuff',
] as const

interface UserProfileProps {
  userData: {
    displayName: string | null
    name: string
    stream_online: boolean
    image: string | null
    createdAt: string
    mmr?: number
    twitchId: string | null
    settings: {
      key: string
      value: unknown
    }[]
  } | null
  subscriptionInfo: {
    isPro: boolean
    isLifetime: boolean
    isGracePeriodPro: boolean
    inGracePeriod: boolean
  }
  username: string
  collection: CollectionSummary | null
  heroPerformance: HeroPerformance[]
  recentMatches: MatchHistoryRow[]
}

type Profile = NonNullable<UserProfileProps['userData']>

const SubscriptionBadge = ({ info }: { info: UserProfileProps['subscriptionInfo'] }) => {
  if (info.isPro) {
    if (info.isGracePeriodPro) {
      return (
        <Tooltip title='Using Pro features during free trial period'>
          <Tag color='blue' className='flex! items-center gap-1 py-0.5'>
            <CrownIcon size={14} className='inline-block flex-shrink-0' />
            <span>Free Trial</span>
          </Tag>
        </Tooltip>
      )
    }

    if (info.isLifetime) {
      return (
        <Tooltip title='Lifetime Pro Subscriber'>
          <Tag color='gold' className='flex! items-center gap-1 py-0.5'>
            <CrownIcon size={14} className='inline-block flex-shrink-0' />
            <span>Lifetime Pro</span>
          </Tag>
        </Tooltip>
      )
    }

    return (
      <Tooltip title='Pro Subscriber'>
        <Tag color='gold' className='flex! items-center gap-1 py-0.5'>
          <CrownIcon size={14} className='inline-block flex-shrink-0' />
          <span>Pro</span>
        </Tag>
      </Tooltip>
    )
  }

  return null
}

const ProfileHeader = ({
  profile,
  login,
  subscriptionInfo,
  collection,
  activeCount,
}: Pick<UserProfileProps, 'subscriptionInfo' | 'collection'> & {
  profile: Profile
  login: string
  activeCount: number
}) => (
  <div className='overflow-hidden border-b border-white/10 bg-[#101321] bg-[radial-gradient(ellipse_at_75%_25%,#332059,transparent_65%)]'>
    <Container className='py-7 sm:py-10'>
      <div className='flex flex-wrap items-center gap-5 sm:gap-8 lg:flex-nowrap'>
        {/* Avatar with live ring */}
        <div className='relative shrink-0'>
          <div
            className={`absolute -inset-1.5 rounded-full ${
              profile.stream_online ? 'bg-red-500/30 motion-safe:animate-pulse' : 'bg-white/5'
            }`}
          />
          <ProfileAvatar
            image={profile.image}
            alt='Profile'
            loading='eager'
            size={100}
            className='relative size-16 rounded-full object-cover ring-2 ring-white/20 sm:size-24'
          />
          {profile.stream_online && (
            <span className='absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-red-600 px-2 py-px text-[10px] font-bold tracking-wide text-white uppercase'>
              Live
            </span>
          )}
        </div>

        {/* Identity, stats, CTAs */}
        <div className='min-w-0 flex-1'>
          <div className='mb-1 flex flex-wrap items-center gap-2'>
            <h1 className='text-2xl font-semibold tracking-tight wrap-anywhere text-white sm:text-4xl'>
              {profile.displayName ?? login}
            </h1>
            {!profile.stream_online && (
              <span className='rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-xs font-medium text-gray-300'>
                Offline
              </span>
            )}
            <SubscriptionBadge info={subscriptionInfo} />
          </div>

          <div className='mb-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-gray-400'>
            {profile.mmr !== undefined && profile.mmr > 0 && (
              <span className='font-medium text-gray-200 tabular-nums'>
                {formatCount(profile.mmr)} MMR
              </span>
            )}
            {profile.stream_online && profile.twitchId !== null && profile.twitchId !== '' && (
              <ProfileWinLossCounter twitchId={profile.twitchId} />
            )}
            <span>
              Using Dotabod since{' '}
              {profile.createdAt === '' ? '...' : formatMonthYear(profile.createdAt)}
            </span>
            <span>{activeCount} commands active</span>
          </div>

          <Link
            target='_blank'
            rel='noopener noreferrer'
            href={`https://twitch.tv/${login}`}
            className='inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#7841de]! px-4 text-sm font-semibold text-white! transition-colors hover:bg-[#6832c9]!'
          >
            Watch on Twitch <ExternalLinkIcon size={16} aria-hidden />
          </Link>
        </div>

        {collection && collection.count > 0 ? (
          <FannedHand username={login} collection={collection} />
        ) : (
          <CollectionTeaser username={login} name={profile.displayName ?? profile.name} />
        )}
      </div>
    </Container>
  </div>
)

interface CommandRow {
  active: ReturnType<typeof getValueOrDefault>
  command: (typeof commands)[number][1]
  card: ReactElement
}

const createCommandRow = (
  key: string,
  command: CommandRow['command'],
  active: CommandRow['active'],
  close?: () => void,
): CommandRow => ({
  active,
  card: (
    <div id={`command-card-${key}`} key={key}>
      <PublicCommandCard
        isOpen={close !== undefined}
        onClose={() => close?.()}
        isEnabled={Boolean(active)}
        command={command}
      />
    </div>
  ),
  command,
})

const getCommandRows = (settings: Profile['settings']) =>
  new Map(
    commands.map(([key, command]) => [
      key,
      createCommandRow(key, command, getValueOrDefault(command.key, settings)),
    ]),
  )

const CommandList = ({ displayName, rows }: { displayName: string | null; rows: CommandRow[] }) => {
  const [permission, setPermission] = useState('All')
  const [enabled, setEnabled] = useState('All')
  const [searchTerm, setSearchTerm] = useState('')
  const filteredCommands = rows.filter(({ active, command }) => {
    if (
      (enabled === 'Enabled' && active !== true) ||
      (enabled === 'Disabled' && active !== false)
    ) {
      return false
    }
    if (permission === 'Mods' && command.allowed !== 'mods') {
      return false
    }
    if (permission === 'Viewers' && command.allowed !== 'all') {
      return false
    }
    return matchesCommand(command, searchTerm)
  })

  return (
    <>
      <h2 className='mb-4 text-xl font-semibold text-white'>Chat commands</h2>
      <div className='mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-[#151927] p-3 sm:px-4'>
        <Segmented value={enabled} onChange={setEnabled} options={statusOptions} />
        <Segmented value={permission} onChange={setPermission} options={permissionOptions} />
        <Input
          placeholder='Search commands...'
          value={searchTerm}
          maxLength={200}
          aria-label='Search commands'
          className='w-full! sm:w-64!'
          onChange={(e) => {
            setSearchTerm(e.target.value.toLowerCase())
          }}
        />
        <span className='ms-auto text-sm text-gray-400'>
          {filteredCommands.length} of {commands.length} commands
        </span>
      </div>

      {filteredCommands.length === 0 && (
        <Empty
          description={
            enabled === 'Enabled'
              ? `${displayName ?? 'This streamer'} has no enabled commands matching your search.`
              : 'No matching commands found.'
          }
          styles={{ image: { height: 60 } }}
        />
      )}

      <div className='mb-16 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4'>
        {filteredCommands.map(({ card }) => card)}
      </div>
    </>
  )
}

const ProfileCommands = ({
  displayName,
  commandsByKey,
}: {
  displayName: string | null
  commandsByKey: Map<string, CommandRow>
}) => {
  const [openCardKey, setOpenCardKey] = useState<string | null>(null)
  const closeCard = () => {
    setOpenCardKey(null)
  }

  // Keep all unaffected card elements stable when opening a shortcut or filtering.
  const rows = Array.from(commandsByKey, ([key, row]) =>
    key === openCardKey ? createCommandRow(key, row.command, row.active, closeCard) : row,
  )
  const enabledFeaturedCommands = FEATURED_COMMAND_KEYS.filter((key) =>
    Boolean(commandsByKey.get(key)?.active),
  )

  return (
    <>
      {/* Featured commands strip */}
      {enabledFeaturedCommands.length > 0 && (
        <section aria-labelledby='popular-commands-heading' className='mb-10'>
          <h2 id='popular-commands-heading' className='mb-3 text-xl font-semibold text-gray-100'>
            Popular commands
          </h2>
          <div className='-mx-1 flex gap-3 overflow-x-auto px-1 pb-2'>
            {enabledFeaturedCommands.map((key) => (
              <button
                key={key}
                type='button'
                onClick={() => {
                  setOpenCardKey(key)
                  setTimeout(() => {
                    document
                      .querySelector(`#command-card-${key}`)
                      ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                  }, 50)
                }}
                className='w-48 flex-shrink-0 cursor-pointer rounded-xl border border-white/10 bg-[#151927] px-4 py-3 text-start transition-colors hover:border-purple-400/60 hover:bg-[#1a1f31] focus-visible:outline-2! focus-visible:outline-offset-2 focus-visible:outline-purple-400'
              >
                <div className='mb-1 font-mono text-sm font-semibold text-purple-300'>
                  {CommandDetail[key].cmd}
                </div>
                <div className='line-clamp-2 text-xs text-gray-400'>
                  {CommandDetail[key].description}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      <CommandList displayName={displayName} rows={rows} />
    </>
  )
}

const PageContent = ({
  userData,
  subscriptionInfo,
  username,
  collection,
  heroPerformance,
  recentMatches,
}: UserProfileProps & { userData: Profile }) => {
  const login = normalizeProfileLogin(username) ?? ''
  const commandsByKey = getCommandRows(userData.settings)
  const activeCount = [...commandsByKey.values()].filter((row) => Boolean(row.active)).length

  return (
    <>
      <ProfileSectionNav current='overview' username={login} />
      <ProfileHeader
        profile={userData}
        login={login}
        subscriptionInfo={subscriptionInfo}
        collection={collection}
        activeCount={activeCount}
      />
      <Container className='py-8'>
        <ProfileMatchOverview
          heroPerformance={heroPerformance}
          recentMatches={recentMatches}
          username={login}
        />
        <ProfileCommands displayName={userData.displayName} commandsByKey={commandsByKey} />
        {/* Bottom conversion CTA */}
        <div className='mb-10 rounded-2xl border border-white/10 bg-[#151927] p-7 text-center sm:p-8'>
          <h2 className='mb-2 text-xl font-semibold tracking-tight text-white'>
            Want these commands for your stream?
          </h2>
          <p className='mx-auto mb-5 max-w-md text-sm text-gray-400'>
            Dotabod adds real-time stats, automated predictions, and smart chat commands to your
            Dota 2 stream. Free to get started.
          </p>
          <Link
            href='/dashboard'
            prefetch={false}
            className='inline-flex min-h-11 items-center justify-center rounded-xl bg-[#7841de]! px-5 text-sm font-semibold text-white! transition-colors hover:bg-[#6832c9]! focus-visible:outline-2! focus-visible:outline-offset-2 focus-visible:outline-purple-400'
          >
            Set up Dotabod for free
          </Link>
          <p className='mt-4 text-sm'>
            <Link
              prefetch={false}
              href='/streamers'
              className='font-medium text-purple-300! transition-colors hover:text-purple-200! focus-visible:outline-2! focus-visible:outline-offset-2 focus-visible:outline-purple-400'
            >
              Browse more Dota 2 streamers →
            </Link>
          </p>
        </div>
      </Container>
    </>
  )
}

const isMaintenanceModeEnabled = function isMaintenanceModeEnabled() {
  return (
    process.env.IS_IN_MAINTENANCE_MODE === 'true' ||
    process.env.NEXT_PUBLIC_IS_IN_MAINTENANCE_MODE === 'true'
  )
}

const buildCollectionSummary = (
  loadouts: Pick<CosmeticLoadout, 'heroId' | 'heroName' | 'items' | 'updatedAt'>[],
  heroes: Record<number, { img?: string }>,
): CollectionSummary => {
  const counts = new Map<string, number>()
  const cards = loadouts
    .map((loadout) => summarizeLoadout(loadout, counts))
    .toSorted((a, b) => b.rank - a.rank)
    .slice(0, 5)
    .map(({ loadout, bestRarity }) => ({
      bestRarity,
      heroId: loadout.heroId,
      heroImg: heroArtwork(heroes, loadout.heroId),
      heroName: loadout.heroName,
    }))

  return { cards, count: loadouts.length, tally: rarityTally(counts, 4, 3) }
}

const CommandsPage = ({
  userData,
  subscriptionInfo,
  username,
  collection,
  heroPerformance,
  recentMatches,
}: UserProfileProps) => {
  // If no user data, show 404
  if (!userData) {
    return (
      <HomepageShell
        streamerPage
        seo={{
          description: 'Streamer not found.',
          noindex: true,
          title: 'Profile not found | Dotabod',
        }}
      >
        <div className='p-6'>
          <Empty description='User not found' />
        </div>
      </HomepageShell>
    )
  }

  const name = userData.displayName ?? userData.name
  const canonicalUrl = `https://dotabod.com/${userData.name}`
  const profileJsonLd: ProfileJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    mainEntity: {
      '@type': 'Person',
      name,
      url: `https://twitch.tv/${userData.name}`,
    },
    url: canonicalUrl,
  }
  if (userData.image !== null && userData.image !== '') {
    profileJsonLd.mainEntity.image = userData.image
  }
  const profileJsonLdText = serializeJsonLd(profileJsonLd)

  return (
    <>
      <Head>
        <script type='application/ld+json'>{profileJsonLdText}</script>
      </Head>
      <HomepageShell
        streamerPage
        seo={{
          canonicalUrl,
          description: `Find Twitch chat commands for ${name}, browse recent Dota 2 matches, and see hero win rates and equipped cosmetics.`,
          ogType: 'profile',
          title: `${name}’s Dota 2 commands and stats | Dotabod`,
        }}
      >
        <PageContent
          userData={userData}
          subscriptionInfo={subscriptionInfo}
          username={username}
          collection={collection}
          heroPerformance={heroPerformance}
          recentMatches={recentMatches}
        />
      </HomepageShell>
    </>
  )
}

export const getServerSideProps: GetServerSideProps<UserProfileProps> = async ({ params, res }) => {
  const rawUsername = params?.username
  if (!Array.isArray(rawUsername) && rawUsername?.toLowerCase() === '[username]') {
    return { redirect: { destination: '/login', permanent: false } }
  }

  // Cache at the edge instead of ISR: with ~30k profile pages swept mostly by crawlers,
  // ISR writes cost more than they save. Stale-while-revalidate keeps repeat hits warm.
  res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=86400')

  const username = normalizeProfileLogin(rawUsername)

  if (isMaintenanceModeEnabled()) {
    return {
      redirect: {
        destination: '/maintenance',
        permanent: false,
      },
    }
  }

  if (username === null) {
    return { notFound: true }
  }

  try {
    // Fetch user data
    const userData = await prisma.user.findFirst({
      select: {
        Account: {
          select: {
            providerAccountId: true,
          },
        },
        cosmeticLoadouts: {
          select: { heroId: true, heroName: true, items: true, updatedAt: true },
        },
        createdAt: true,
        displayName: true,
        id: true,
        image: true,
        mmr: true,
        name: true,
        settings: {
          select: {
            key: true,
            value: true,
          },
          where: {
            key: {
              startsWith: 'command',
            },
          },
        },
        stream_online: true,
      },
      where: {
        name: username,
      },
    })

    if (!userData) {
      return { notFound: true }
    }

    const [subscription, groups, recentMatchRows, heroesModule] = await Promise.all([
      getSubscription(userData.id),
      loadMatchResults(prisma.matches, { userId: userData.id, won: { not: null } }),
      prisma.matches.findMany({
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        select: {
          created_at: true,
          dire_score: true,
          game_mode: true,
          hero_name: true,
          is_doubledown: true,
          is_party: true,
          kda: true,
          lobby_type: true,
          matchId: true,
          myTeam: true,
          radiant_score: true,
          won: true,
        },
        take: 5,
        where: { userId: userData.id, won: { not: null } },
      }),
      import('dotaconstants/build/heroes.json'),
    ])

    const collection = buildCollectionSummary(userData.cosmeticLoadouts, heroesModule.default)
    const heroPerformance = buildHeroPerformance(groups, heroesModule.default)
    const recentMatches = buildMatchRows(recentMatchRows, heroPerformance)

    const subscriptionInfo = {
      inGracePeriod: false,
      isGracePeriodPro: false,
      isLifetime: subscription?.transactionType === 'LIFETIME',
      isPro: subscription?.tier === 'PRO',
    }

    return {
      props: {
        collection,
        heroPerformance,
        recentMatches,
        subscriptionInfo,
        userData: {
          createdAt: userData.createdAt.toISOString(),
          displayName: userData.displayName,
          image: userData.image,
          mmr: userData.mmr,
          name: userData.name,
          settings: userData.settings,
          stream_online: userData.stream_online,
          twitchId: userData.Account?.providerAccountId ?? null,
        },
        username,
      },
    }
  } catch (error) {
    res.setHeader('Cache-Control', 'private, no-store')
    throw error
  }
}

export default CommandsPage
