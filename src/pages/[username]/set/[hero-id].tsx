import { ArrowLeft, ArrowRight, ArrowUpRight } from 'lucide-react'
import type { GetServerSideProps } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { useEffect } from 'react'
import type { EffectCallback } from 'react'

import { Container } from '@/components/container'
import {
  hexA,
  ItemTile,
  RarityChip,
  rarityOf,
  rarityRank,
  sortByRarity,
  rarityTally,
} from '@/components/CosmeticSet'
import type { CosmeticItem } from '@/components/CosmeticSet'
import { heroArtwork, orderLoadouts, readCosmetics } from '@/components/CosmeticSet/loadouts'
import HomepageShell from '@/components/Homepage/homepage-shell'
import { ProfileIdentity, ProfileSectionNav } from '@/components/profile-section-nav'
import prisma from '@/lib/db'

interface Sibling {
  heroId: number
  heroName: string
}

interface DetailPageProps {
  username: string
  displayName: string
  image?: string | null
  heroId: number
  heroImage: string | null
  heroName: string
  items: CosmeticItem[]
  updatedIso: string
  updatedLabel: string
  position: number
  total: number
  prev: Sibling | null
  next: Sibling | null
}

const updatedDate = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
})

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)

const useHeroNavigation = (username: string, previousId?: number, nextId?: number) => {
  const router = useRouter()
  useEffect((): ReturnType<EffectCallback> => {
    if (previousId === undefined && nextId === undefined) {
      return
    }
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event.target)) {
        return
      }
      if (event.key === 'ArrowLeft' && previousId !== undefined) {
        void router.push(`/${username}/set/${previousId}`)
      }
      if (event.key === 'ArrowRight' && nextId !== undefined) {
        void router.push(`/${username}/set/${nextId}`)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  }, [router, username, previousId, nextId])
}

const summarizeRarities = (items: CosmeticItem[]) => {
  const counts = new Map<string, number>()
  for (const { rarity } of items) {
    if (rarity !== null && rarity !== undefined && rarity !== '') {
      counts.set(rarity, (counts.get(rarity) ?? 0) + 1)
    }
  }
  return rarityTally(counts, 3, 4)
}

const DetailPage = ({
  username,
  displayName,
  image = null,
  heroId,
  heroImage,
  heroName,
  items,
  updatedIso,
  updatedLabel,
  position,
  total,
  prev,
  next,
}: DetailPageProps) => {
  useHeroNavigation(username, prev?.heroId, next?.heroId)

  const sorted = sortByRarity(items)
  const featured =
    items.length >= 6 ? sorted.slice(0, 3).filter((item) => rarityRank(item) >= 2) : []
  const summaryChips = summarizeRarities(items)
  const top = sorted.at(0)
  const topAccent = (top === undefined ? undefined : rarityOf(top)?.color) ?? '#9146ff'

  const pageTitle = `${displayName}'s ${heroName} cosmetics | Dotabod`
  const pageDescription = `${heroName} loadout: ${items.length} equipped cosmetics, each linked to the Steam Community Market.`

  return (
    <HomepageShell
      streamerPage
      seo={{
        canonicalUrl: `https://dotabod.com/${username}/set/${heroId}`,
        description: pageDescription,
        noindex: true,
        title: pageTitle,
      }}
    >
      <ProfileSectionNav current='collection' username={username} />
      <header className='relative overflow-hidden border-b border-white/10 bg-[#101321]'>
        {heroImage !== null && heroImage !== '' && (
          <Image
            unoptimized
            width={256}
            height={144}
            aria-hidden
            src={heroImage}
            alt=''
            className='absolute inset-y-0 end-0 h-full w-2/3 object-cover object-center opacity-50'
          />
        )}
        <div
          aria-hidden
          className='absolute inset-0'
          style={{
            background: `radial-gradient(80% 120% at 78% 30%, ${hexA(topAccent, 0.22)}, transparent 60%)`,
          }}
        />
        <div
          aria-hidden
          className='absolute inset-0 bg-gradient-to-r from-[#101321] via-[#101321]/75 to-transparent rtl:bg-gradient-to-l'
        />

        <Container className='relative py-7 sm:py-10'>
          <ProfileIdentity
            username={username}
            displayName={displayName}
            image={image}
            showTwitchLink={false}
            trail={[{ href: `/${username}/set`, label: 'Collection' }, { label: heroName }]}
          />

          <h1 className='mt-4 text-3xl font-semibold tracking-tight text-white sm:text-4xl'>
            {heroName}
          </h1>

          <div className='mt-4 flex flex-wrap items-center gap-x-3 gap-y-2'>
            <span className='text-sm text-gray-300'>
              {items.length} equipped {items.length === 1 ? 'cosmetic' : 'cosmetics'}
            </span>
            {summaryChips.length > 0 && (
              <>
                <span aria-hidden className='text-gray-500'>
                  ·
                </span>
                {summaryChips.map((c) => (
                  <RarityChip key={c.rarity} rarity={c.rarity} count={c.count} />
                ))}
              </>
            )}
          </div>
        </Container>
      </header>

      {/* Binder navigation: flip to the adjacent hero in the collection. */}
      <div className='border-b border-white/10 bg-[#101321]/70'>
        <Container className='flex items-center justify-between gap-3 py-3.5 text-sm'>
          {prev ? (
            <Link
              href={`/${username}/set/${prev.heroId}`}
              className='inline-flex min-w-0 items-center gap-1.5 rounded-sm text-gray-300! transition-colors hover:text-white! focus-visible:outline-2! focus-visible:outline-offset-2 focus-visible:outline-purple-400'
            >
              <ArrowLeft size={16} className='flex-shrink-0 rtl:rotate-180' />
              <span className='truncate'>{prev.heroName}</span>
            </Link>
          ) : (
            <span />
          )}
          <Link
            href={`/${username}/set`}
            className='flex-shrink-0 rounded-lg border border-white/10 bg-[#151927] px-3 py-1.5 text-xs font-medium text-gray-300! tabular-nums transition-colors hover:border-white/20 hover:text-white! focus-visible:outline-2! focus-visible:outline-offset-2 focus-visible:outline-purple-400'
          >
            {position} of {total}
          </Link>
          {next ? (
            <Link
              href={`/${username}/set/${next.heroId}`}
              className='inline-flex min-w-0 items-center justify-end gap-1.5 rounded-sm text-gray-300! transition-colors hover:text-white! focus-visible:outline-2! focus-visible:outline-offset-2 focus-visible:outline-purple-400'
            >
              <span className='truncate'>{next.heroName}</span>
              <ArrowRight size={16} className='flex-shrink-0 rtl:rotate-180' />
            </Link>
          ) : (
            <span />
          )}
        </Container>
      </div>

      <Container className='py-7 sm:py-9'>
        {featured.length > 0 && (
          <section className='mb-12'>
            <h2 className='mb-4 text-xl font-semibold tracking-tight text-gray-100'>Spotlight</h2>
            <div className='grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3'>
              {featured.map((item) => (
                <ItemTile key={item.defindex} item={item} featured />
              ))}
            </div>
          </section>
        )}

        <section>
          {featured.length > 0 && (
            <h2 className='mb-4 text-xl font-semibold tracking-tight text-gray-100'>
              Full loadout
            </h2>
          )}
          <div className='grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 xl:grid-cols-5'>
            {sorted.map((item) => (
              <ItemTile key={item.defindex} item={item} />
            ))}
          </div>
        </section>

        <div className='mt-12 flex flex-col items-center gap-2 text-center text-xs text-gray-400'>
          <p>
            Marketable items link to the Steam Community Market. Captured{' '}
            <time dateTime={updatedIso}>{updatedLabel}</time>.
          </p>
          <Link
            href={`/${username}/set`}
            className='inline-flex items-center gap-1 rounded-sm font-medium text-purple-300! transition-colors hover:text-purple-200! focus-visible:outline-2! focus-visible:outline-offset-2 focus-visible:outline-purple-400'
          >
            Back to the collection
            <ArrowUpRight size={14} aria-hidden />
          </Link>
        </div>
      </Container>
    </HomepageShell>
  )
}

export const getServerSideProps: GetServerSideProps<DetailPageProps> = async ({ params }) => {
  const login = params?.username
  const heroIdParam = params?.['hero-id'] ?? params?.heroId
  const heroId = Number(Array.isArray(heroIdParam) ? heroIdParam[0] : heroIdParam)
  if (login === undefined || login === '' || Array.isArray(login) || !Number.isInteger(heroId)) {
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

  const ordered = orderLoadouts(user.cosmeticLoadouts)
  const idx = ordered.findIndex(({ loadout }) => loadout.heroId === heroId)
  if (idx === -1) {
    return { notFound: true }
  }

  const current = ordered[idx].loadout
  const prevSib = ordered[idx - 1]?.loadout
  const nextSib = ordered[idx + 1]?.loadout

  const { default: heroes } = await import('dotaconstants/build/heroes.json')

  return {
    props: {
      displayName: user.displayName ?? user.name,
      heroId: current.heroId,
      heroImage: heroArtwork(heroes, current.heroId),
      heroName: current.heroName,
      image: user.image ?? null,
      items: readCosmetics(current.items),
      next: nextSib === undefined ? null : { heroId: nextSib.heroId, heroName: nextSib.heroName },
      position: idx + 1,
      prev: prevSib === undefined ? null : { heroId: prevSib.heroId, heroName: prevSib.heroName },
      total: ordered.length,
      updatedIso: current.updatedAt.toISOString(),
      updatedLabel: updatedDate.format(current.updatedAt),
      username: user.name,
    },
  }
}

export default DetailPage
