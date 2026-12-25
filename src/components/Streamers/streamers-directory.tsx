import { Select } from 'antd'
import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'
import type { ReactElement, ReactNode } from 'react'

import { StreamerCard } from '@/components/Streamers/streamer-card'
import type { StreamerSummary } from '@/components/Streamers/streamer-card'
import { smallMedal, tierDisplayOrder, tierEmblem, tierLabel, tierRangeLabel } from '@/lib/ranks'
import type { StreamerTier } from '@/lib/ranks'

type SortKey = 'mmr_desc' | 'mmr_asc' | 'followers_desc'

const sortOptions: { label: string; value: SortKey }[] = [
  { label: 'MMR: high to low', value: 'mmr_desc' },
  { label: 'MMR: low to high', value: 'mmr_asc' },
  { label: 'Most followers', value: 'followers_desc' },
]

const compareFollowers = (a: StreamerSummary, b: StreamerSummary) =>
  (b.followers ?? -1) - (a.followers ?? -1)
const compareMmrAscending = (a: StreamerSummary, b: StreamerSummary) => a.mmr - b.mmr
const compareMmrDescending = (a: StreamerSummary, b: StreamerSummary) => b.mmr - a.mmr

const comparators = {
  followers_desc: compareFollowers,
  mmr_asc: compareMmrAscending,
  mmr_desc: compareMmrDescending,
}

// Immortal sorts by standing (best first) regardless of the chosen MMR sort, since the
// leaderboard number is the meaningful ranking there.
const immortalComparator = (a: StreamerSummary, b: StreamerSummary): number => {
  const sa = a.standing ?? Number.POSITIVE_INFINITY
  const sb = b.standing ?? Number.POSITIVE_INFINITY
  if (sa !== sb) {
    return sa - sb
  }
  return b.mmr - a.mmr
}

interface Group {
  tier: StreamerTier
  entries: { streamer: StreamerSummary; card: ReactElement }[]
}

// Build the keyed elements before the sort control. A sort then moves the same cards
// between positions without re-rendering their profile links, avatars and medals.
const buildGroups = (streamers: StreamerSummary[]) => {
  const byTier = new Map<StreamerTier, Group>()
  for (const streamer of streamers) {
    const { tier } = streamer
    let group = byTier.get(tier)
    if (!group) {
      group = { entries: [], tier }
      byTier.set(tier, group)
    }
    group.entries.push({ card: <StreamerCard key={streamer.name} streamer={streamer} />, streamer })
  }
  return tierDisplayOrder.flatMap((tier) => byTier.get(tier) ?? [])
}

const sectionId = (tier: StreamerTier) => `roster-${tier}`
const findSection = (tier: StreamerTier) =>
  document.querySelector<HTMLElement>(`#${sectionId(tier)}`)

const TierGroupSection = ({
  group,
  live = false,
  sort,
}: {
  group: Group
  live?: boolean
  sort: SortKey
}) => {
  const headingId = `${live ? 'live-' : ''}tier-${group.tier}`
  const compare = group.tier === 'immortal' ? immortalComparator : comparators[sort]
  const entries = group.entries.toSorted((a, b) => compare(a.streamer, b.streamer))
  return (
    <section
      id={live ? undefined : sectionId(group.tier)}
      data-tier={live ? undefined : group.tier}
      aria-labelledby={headingId}
    >
      <div className='mb-5 flex items-center gap-3 border-b border-white/10 pb-3'>
        <Image
          src={`/images/ranks/${smallMedal(tierEmblem[group.tier])}`}
          alt=''
          width={36}
          height={36}
          className='h-9 w-9 flex-shrink-0 object-contain'
        />
        <div className='min-w-0 flex-1'>
          <h3 id={headingId} className='text-lg leading-tight font-semibold text-gray-100'>
            {tierLabel[group.tier]}
          </h3>
          <p className='text-xs text-gray-400'>{tierRangeLabel(group.tier)}</p>
        </div>
        <span className='text-sm text-gray-400 tabular-nums'>{entries.length}</span>
      </div>
      <div className='grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'>
        {entries.map(({ card }) => card)}
      </div>
    </section>
  )
}

const watchSections = (
  sections: Map<HTMLElement, StreamerTier>,
  height: number,
  onActive: (tier: StreamerTier) => void,
) => {
  // Intersections arrive as changes. Keep the visible sections in document order even
  // when scrolling back up, without measuring or sorting their bounding rectangles.
  const visible = new Set<Element>()
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) {
          visible.add(target)
        } else {
          visible.delete(target)
        }
      }
      for (const [section, tier] of sections) {
        if (visible.has(section)) {
          onActive(tier)
          break
        }
      }
    },
    { rootMargin: `-${height + 8}px 0px -65% 0px`, threshold: 0 },
  )
  for (const section of sections.keys()) {
    section.style.scrollMarginTop = `${height + 16}px`
    observer.observe(section)
  }
  return observer
}

const observeRail = (
  rail: HTMLElement,
  groups: Group[],
  onActive: (tier: StreamerTier) => void,
) => {
  const sections = new Map<HTMLElement, StreamerTier>()
  for (const { tier } of groups) {
    const section = findSection(tier)
    if (section) {
      sections.set(section, tier)
    }
  }

  // Wrapping pills change the sticky rail's border box. Only a change in height
  // requires a new intersection margin, and neither dimension needs React state.
  let height: number | undefined
  let spy: IntersectionObserver | undefined
  const resize = new ResizeObserver(([entry]) => {
    const nextHeight = entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height
    if (height !== nextHeight) {
      height = nextHeight
      spy?.disconnect()
      spy = watchSections(sections, height, onActive)
    }
  })
  resize.observe(rail, { box: 'border-box' })
  return () => {
    resize.disconnect()
    spy?.disconnect()
  }
}

const RankRail = ({ groups, children }: { groups: Group[]; children: ReactNode }) => {
  const [activeTier, setActiveTier] = useState<StreamerTier | null>(null)
  const railRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const rail = railRef.current
    return rail && groups.length > 0 ? observeRail(rail, groups, setActiveTier) : undefined
  }, [groups])

  const jumpTo = (tier: StreamerTier) => {
    const section = findSection(tier)
    if (!section) {
      return
    }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    section.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    setActiveTier(tier)
  }

  return (
    <div
      ref={railRef}
      className='sticky top-0 z-20 -mx-4 mb-8 border-b border-white/10 bg-[#151927] px-4 py-2.5 sm:mx-0 sm:mb-10 sm:rounded-xl sm:border sm:border-white/10 sm:px-3.5 sm:py-3'
    >
      <div className='flex min-w-0 items-center gap-3'>
        {/* Pills wrap instead of scrolling so every rank stays visible on a phone;
              min-w-0 lets this flex child shrink to the viewport width. */}
        <nav aria-label='Jump to rank' className='-my-1 flex min-w-0 flex-1 flex-wrap gap-1.5 py-1'>
          {groups.map(({ tier, entries }) => {
            const active = activeTier === tier
            return (
              <button
                key={tier}
                type='button'
                onClick={() => {
                  jumpTo(tier)
                }}
                aria-controls={sectionId(tier)}
                aria-current={active ? 'true' : undefined}
                className={`group flex min-h-9 flex-shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-2 text-sm font-medium transition-colors duration-200 focus-visible:outline-2! focus-visible:outline-offset-2 focus-visible:outline-purple-400 sm:min-h-0 sm:px-2.5 sm:py-1 sm:text-xs ${
                  active
                    ? 'border-purple-500/60 bg-purple-500/15 text-purple-200'
                    : 'border-white/10 bg-[#0d101a] text-gray-300 hover:border-white/20 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Image
                  src={`/images/ranks/${smallMedal(tierEmblem[tier])}`}
                  alt=''
                  width={18}
                  height={18}
                  className='h-[18px] w-[18px] flex-shrink-0 object-contain'
                />
                <span>{tierLabel[tier]}</span>
                <span className={`tabular-nums ${active ? 'text-purple-300/80' : 'text-gray-400'}`}>
                  {entries.length}
                </span>
              </button>
            )
          })}
        </nav>
        {children}
      </div>
    </div>
  )
}

const SortableDirectory = ({
  liveGroups,
  rosterGroups,
}: {
  liveGroups: Group[]
  rosterGroups: Group[]
}) => {
  const [sort, setSort] = useState<SortKey>('mmr_desc')

  return (
    <>
      {/* Currently live streamers, grouped by rank, sitting above the full directory so
          they're the first thing visitors see when anyone is playing. */}
      {liveGroups.length > 0 && (
        <section aria-labelledby='live-now-heading' className='mb-14'>
          <h2
            id='live-now-heading'
            className='mb-6 text-xl font-semibold tracking-tight text-white'
          >
            Live now
          </h2>
          <div className='space-y-12'>
            {liveGroups.map((group) => (
              <TierGroupSection key={group.tier} group={group} live sort={sort} />
            ))}
          </div>
        </section>
      )}

      <h2 className='mb-1 text-xl font-semibold tracking-tight text-white'>
        Browse offline streamers by rank
      </h2>
      <p className='mb-6 text-sm text-gray-400'>
        Recently active streamers who aren&apos;t live right now. Jump to your bracket to find
        someone to follow.
      </p>

      <RankRail groups={rosterGroups}>
        <div className='hidden shrink-0 sm:block'>
          <Select<SortKey>
            value={sort}
            onChange={setSort}
            options={sortOptions}
            size='small'
            variant='borderless'
            style={{ width: 168 }}
            aria-label='Sort streamers within each rank'
          />
        </div>
      </RankRail>

      {/* Mobile sort, below the rail so the rank pills get full width up top. Large size
          gives it a 40px touch target; the label clarifies the bare control. */}
      <div className='mb-8 flex items-center justify-end gap-2 sm:hidden'>
        <span className='text-xs text-gray-400'>Sort</span>
        <Select<SortKey>
          value={sort}
          onChange={setSort}
          options={sortOptions}
          size='large'
          aria-label='Sort streamers within each rank'
          popupMatchSelectWidth={false}
          className='w-48 max-w-full'
        />
      </div>

      <div className='space-y-12'>
        {rosterGroups.map((group) => (
          <TierGroupSection key={group.tier} group={group} sort={sort} />
        ))}
      </div>
    </>
  )
}

export const StreamersDirectory = ({
  live,
  roster,
}: {
  live: StreamerSummary[]
  roster: StreamerSummary[]
}) => <SortableDirectory liveGroups={buildGroups(live)} rosterGroups={buildGroups(roster)} />
