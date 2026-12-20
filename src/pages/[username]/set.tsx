import { ArrowUpRight, Sparkles } from 'lucide-react'
import type { GetServerSideProps } from 'next'
import Image from 'next/image'
import Link from 'next/link'

import { Container } from '@/components/container'
import { hexA, HeroCard, rarityMeta, RarityChip, rarityTally } from '@/components/CosmeticSet'
import type { HeroCardData } from '@/components/CosmeticSet'
import { heroArtwork, orderLoadouts } from '@/components/CosmeticSet/loadouts'
import HomepageShell from '@/components/Homepage/homepage-shell'
import { ProfileIdentity, ProfileSectionNav } from '@/components/profile-section-nav'
import prisma from '@/lib/db'

type Card = HeroCardData & { updatedIso: string }

const updatedDate = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeZone: 'UTC',
})

interface SetPageProps {
  username: string
  displayName: string
  image: string | null
  rosterSize: number
  cards: Card[]
  // Whole-collection tally of the trophy rarities (legendary and up), rarest first.
  tally: { rarity: string; count: number }[]
}

const CompletionMeter = ({
  collected,
  roster,
  accent,
}: {
  collected: number
  roster: number
  accent: string
}) => {
  const pct = roster > 0 ? Math.min(100, Math.round((collected / roster) * 100)) : 0
  return (
    <div className='max-w-md'>
      <div className='flex items-baseline justify-between text-sm'>
        <span className='font-medium text-gray-200'>
          {collected} of {roster} heroes collected
        </span>
        <span className='text-gray-400'>{pct}%</span>
      </div>
      <div className='mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10'>
        <div
          className='h-full rounded-full transition-[width] duration-500 ease-out'
          style={{
            background: `linear-gradient(90deg, ${hexA(accent, 0.5)}, ${accent})`,
            width: `${pct}%`,
          }}
        />
      </div>
    </div>
  )
}

// Faint placeholders for heroes not yet played: empty slots in the binder, there to
// be filled. Kept to a teaser count so a sparse collection still feels aspirational.
const GhostSlot = () => (
  <div className='flex aspect-[5/7] items-center justify-center rounded-2xl border border-dashed border-white/10 bg-[#151927]/40'>
    <Sparkles size={20} className='text-gray-600' aria-hidden />
  </div>
)

const EmptyBinder = ({ displayName }: { displayName: string }) => (
  <div className='py-6 sm:py-12'>
    <div className='mx-auto max-w-xl text-center'>
      <h2 className='text-xl font-semibold text-white sm:text-2xl'>No hero sets yet</h2>
      <p className='mx-auto mt-3 max-w-md text-sm leading-6 text-gray-400'>
        When {displayName} picks a hero on stream, its equipped set gets pulled into the collection.
        Anyone in chat can also type{' '}
        <span className='rounded border border-white/10 bg-[#151927] px-1.5 py-0.5 font-mono text-xs font-semibold text-purple-300'>
          !set
        </span>{' '}
        to capture the current hero.
      </p>
    </div>
    <div className='mx-auto mt-10 grid max-w-md grid-cols-2 gap-4 opacity-40 sm:grid-cols-4'>
      {Array.from({ length: 4 }).map((_, i) => (
        <GhostSlot key={i} />
      ))}
    </div>
  </div>
)

const collectionAccent = (featured: Card | undefined, first: Card | undefined) =>
  rarityMeta(featured?.bestRarity)?.color ?? rarityMeta(first?.bestRarity)?.color ?? '#9146ff'

const SetPage = ({ username, displayName, image, rosterSize, cards, tally }: SetPageProps) => {
  const collected = cards.length
  const hasCards = collected > 0
  const featured = cards.find((c) => c.justPlayed === true) ?? cards.at(0)
  const rest = featured === undefined ? cards : cards.filter((c) => c.heroId !== featured.heroId)
  const remaining = Math.max(0, rosterSize - collected)
  const ghostCount = Math.min(6, remaining)

  const topAccent = collectionAccent(featured, cards.at(0))

  const pageTitle = `${displayName}'s hero cosmetic collection | Dotabod`
  const pageDescription = hasCards
    ? `${collected} heroes collected, each with the cosmetic set ${displayName} equipped on stream.`
    : `${displayName}'s hero cosmetic collection on Dotabod.`

  return (
    <HomepageShell
      streamerPage
      seo={{
        canonicalUrl: `https://dotabod.com/${username}/set`,
        description: pageDescription,
        noindex: true,
        title: pageTitle,
      }}
    >
      <ProfileSectionNav current='collection' username={username} />
      <header className='relative overflow-hidden border-b border-white/10 bg-[#101321]'>
        <div
          aria-hidden
          className='absolute inset-0'
          style={{
            background: `radial-gradient(70% 110% at 80% 0%, ${hexA(topAccent, 0.18)}, transparent 60%)`,
          }}
        />
        <Container className='relative grid items-center gap-6 py-7 sm:py-10 lg:grid-cols-2'>
          <div>
            <ProfileIdentity username={username} displayName={displayName} image={image} />

            <h1 className='mt-4 text-3xl font-semibold tracking-tight text-white sm:text-4xl'>
              Cosmetic collection
            </h1>

            {hasCards && (
              <>
                <div className='mt-6'>
                  <CompletionMeter collected={collected} roster={rosterSize} accent={topAccent} />
                </div>
                {tally.length > 0 && (
                  <div className='mt-5 flex flex-wrap items-center gap-2'>
                    {tally.map((c) => (
                      <RarityChip key={c.rarity} rarity={c.rarity} count={c.count} />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
          {featured && (
            <Link
              href={`/${username}/set/${featured.heroId}`}
              className='group flex min-w-0 items-center gap-4 rounded-2xl border border-white/15 bg-[#151927]! p-3 transition-colors hover:border-purple-400/50 hover:bg-[#1a1f31]! focus-visible:outline-2! focus-visible:outline-purple-400 sm:gap-6 sm:p-4'
            >
              {featured.heroImg !== null && (
                <Image
                  unoptimized
                  width={144}
                  height={160}
                  src={featured.heroImg}
                  alt=''
                  className='h-28 w-24 shrink-0 rounded-xl object-cover sm:h-40 sm:w-36'
                />
              )}
              <div className='min-w-0'>
                <p className='text-xs font-medium text-purple-200'>Latest hero set</p>
                <h2 className='mt-1 text-xl font-semibold tracking-tight text-white sm:text-2xl'>
                  {featured.heroName}
                </h2>
                <p className='mt-1 text-sm text-gray-300'>
                  {featured.itemCount} equipped{' '}
                  {featured.itemCount === 1 ? 'cosmetic' : 'cosmetics'}
                </p>
                {featured.updatedLabel !== undefined && featured.updatedLabel !== '' && (
                  <time className='block text-xs text-gray-400' dateTime={featured.updatedIso}>
                    {featured.updatedLabel}
                  </time>
                )}
                <span className='mt-3 inline-flex items-center gap-1 text-sm font-medium text-purple-300 group-hover:text-purple-200'>
                  View the full set <ArrowUpRight size={14} aria-hidden />
                </span>
              </div>
            </Link>
          )}
        </Container>
      </header>

      <Container className='py-7 sm:py-9'>
        {hasCards ? (
          <>
            {rest.length > 0 && (
              <section>
                <h2 className='mb-4 text-xl font-semibold tracking-tight text-gray-100'>
                  Hero sets
                </h2>
                <div className='grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 xl:grid-cols-5'>
                  {rest.map((card) => (
                    <HeroCard key={card.heroId} username={username} card={card} />
                  ))}
                  {ghostCount > 0 &&
                    Array.from({ length: ghostCount }).map((_, i) => <GhostSlot key={`g${i}`} />)}
                </div>
              </section>
            )}

            {remaining > 0 && (
              <p className='mt-8 text-center text-xs text-gray-400'>
                {remaining} more {remaining === 1 ? 'hero' : 'heroes'} left to discover.
              </p>
            )}
          </>
        ) : (
          <EmptyBinder displayName={displayName} />
        )}
      </Container>
    </HomepageShell>
  )
}

export const getServerSideProps: GetServerSideProps<SetPageProps> = async ({ params }) => {
  const login = params?.username
  if (login === undefined || login === '' || Array.isArray(login)) {
    return { notFound: true }
  }
  const username = login.toLowerCase()

  const user = await prisma.user.findFirst({
    select: {
      cosmeticLoadouts: {
        select: { heroId: true, heroName: true, items: true, updatedAt: true },
      },
      displayName: true,
      image: true,
      name: true,
    },
    where: { name: username },
  })

  if (!user) {
    return { notFound: true }
  }

  // Loaded here (not at module scope) so the hero map stays out of the client bundle.
  const { default: heroes } = await import('dotaconstants/build/heroes.json')
  const rosterSize = Object.keys(heroes).length

  const loadouts = user.cosmeticLoadouts
  let newest = loadouts.at(0)
  for (const loadout of loadouts) {
    if (newest === undefined || loadout.updatedAt > newest.updatedAt) {
      newest = loadout
    }
  }

  const counts = new Map<string, number>()
  const cards = orderLoadouts(loadouts, counts).map(({ bestRarity, itemCount, loadout }) => {
    const card: Card = {
      heroId: loadout.heroId,
      heroImg: heroArtwork(heroes, loadout.heroId, true),
      heroName: loadout.heroName,
      itemCount,
      justPlayed: loadout === newest,
      updatedIso: loadout.updatedAt.toISOString(),
      updatedLabel: updatedDate.format(loadout.updatedAt),
    }
    if (bestRarity !== null) {
      card.bestRarity = bestRarity
    }
    return card
  })
  const tally = rarityTally(counts, 4, 4)

  return {
    props: {
      cards,
      displayName: user.displayName ?? user.name,
      image: user.image,
      rosterSize,
      tally,
      username: user.name,
    },
  }
}

export default SetPage
