import Image from 'next/image'
import Link from 'next/link'
import type { PointerEvent } from 'react'

import { cancelCardMove, moveCard } from '@/lib/card-pointer'

import { hexA, RARITY_META } from './cosmetics'

export interface HeroCardData {
  heroId: number
  heroName: string
  heroImg: string | null
  itemCount: number
  bestRarity?: string
  updatedLabel?: string
  justPlayed?: boolean
}

type Size = 'sm' | 'md' | 'lg'

const SIZE: Record<Size, { name: string; meta: string }> = {
  lg: { meta: 'text-xs', name: 'text-xl sm:text-2xl' },
  md: { meta: 'text-[11px]', name: 'text-base' },
  sm: { meta: 'text-[10px]', name: 'text-sm' },
}

// Treatment tiers (the Pokémon holo-vs-common instinct): chase cards earn the most
// ornament, commons stay quiet. Variance carries information (who owns the rares).
const shadow = (rank: number, accent: string) => {
  if (rank >= 5) {
    return `0 0 0 1px ${hexA(accent, 0.8)}, 0 12px 40px ${hexA(accent, 0.28)}`
  }
  return rank >= 2 ? `0 8px 30px ${hexA(accent, 0.16)}` : '0 6px 20px rgba(0,0,0,0.35)'
}

const tiltCard = (card: HTMLElement, x: number, y: number, rect: DOMRect) => {
  const px = x / rect.width
  const py = y / rect.height
  card.style.setProperty('--rx', `${(0.5 - py) * 10}deg`)
  card.style.setProperty('--ry', `${(px - 0.5) * 10}deg`)
  card.style.setProperty('--mx', `${px * 100}%`)
  card.style.setProperty('--my', `${py * 100}%`)
  card.style.setProperty('--sheen', '1')
}

let reducedMotion: MediaQueryList | undefined

const onMove = (event: PointerEvent<HTMLAnchorElement>) => {
  reducedMotion ??= window.matchMedia('(prefers-reduced-motion: reduce)')
  if (event.pointerType !== 'touch' && !reducedMotion.matches) {
    moveCard(event, tiltCard)
  }
}

const reset = ({ currentTarget: card }: PointerEvent<HTMLAnchorElement>) => {
  cancelCardMove(card)
  card.style.removeProperty('--rx')
  card.style.removeProperty('--ry')
  card.style.removeProperty('--sheen')
}

const formatCardAriaLabel = (card: HeroCardData, rarityLabel: string | undefined): string => {
  const itemLabel = card.itemCount === 1 ? 'cosmetic' : 'cosmetics'
  const raritySuffix = rarityLabel === undefined ? '' : `, up to ${rarityLabel}`
  return `${card.heroName}, ${card.itemCount} ${itemLabel}${raritySuffix}`
}

const Corner = ({ pos, accent }: { pos: string; accent: string }) => (
  <span
    aria-hidden
    className={`absolute h-4 w-4 border-t-2 border-l-2 ${pos}`}
    style={{ borderColor: hexA(accent, 0.85) }}
  />
)

// A hero in the collection, rendered as a trading card: 5:7 portrait, full-bleed
// splash art, a bottom scrim with name + best rarity. On pointer-move it tilts and a
// sheen follows the cursor — the holographic-card feel — unless reduced motion is set.
export const HeroCard = ({
  username,
  card,
  size = 'md',
  className = '',
}: {
  username: string
  card: HeroCardData
  size?: Size
  className?: string
}) => {
  const meta = card.bestRarity === undefined ? undefined : RARITY_META[card.bestRarity]
  const accent = meta?.color ?? '#9146ff'
  const rank = meta?.rank ?? -1
  const s = SIZE[size]

  return (
    <Link
      href={`/${username}/set/${card.heroId}`}
      onPointerMove={onMove}
      onPointerLeave={reset}
      onPointerCancel={reset}
      prefetch={false}
      className={`group/card block rounded-2xl focus-visible:ring-2 focus-visible:ring-purple-400 focus-visible:outline-none motion-safe:[perspective:900px] ${className}`}
      aria-label={formatCardAriaLabel(card, meta?.label)}
    >
      <div
        className='relative aspect-[5/7] overflow-hidden rounded-2xl border bg-[#151927] transition-transform duration-200 ease-out motion-safe:transform-[rotateX(var(--rx,0deg))_rotateY(var(--ry,0deg))] motion-safe:group-hover/card:-translate-y-0.5'
        style={{
          borderColor: hexA(accent, rank < 2 ? 0.3 : 0.55),
          boxShadow: shadow(rank, accent),
        }}
      >
        {/* Hero splash as the card face. */}
        {card.heroImg !== null && card.heroImg !== '' ? (
          <Image
            fill
            sizes='(max-width: 640px) 45vw, 240px'
            unoptimized
            src={card.heroImg}
            alt={card.heroName}
            loading='lazy'
            className='absolute inset-0 h-full w-full object-cover object-center'
          />
        ) : (
          <div
            aria-hidden
            className='absolute inset-0'
            style={{
              background: `radial-gradient(circle at 50% 35%, ${hexA(accent, 0.22)}, #0b0d12 70%)`,
            }}
          />
        )}

        {/* Rarity wash over the art so the card reads as its quality at a glance. */}
        <div
          aria-hidden
          className='absolute inset-0'
          style={{
            background: `linear-gradient(180deg, ${hexA(accent, rank < 2 ? 0.04 : 0.1)} 0%, transparent 35%, rgba(8,10,14,0.55) 72%, rgba(8,10,14,0.96) 100%)`,
          }}
        />

        {/* Cursor-tracked sheen — the holographic sweep. Paint-only; off when reduced. */}
        <div
          aria-hidden
          className='pointer-events-none absolute inset-0 opacity-[var(--sheen,0)] mix-blend-screen transition-opacity duration-200 motion-reduce:hidden'
          style={{
            background: `radial-gradient(40% 30% at var(--mx,50%) var(--my,0%), ${hexA(accent, 0.5)}, transparent 70%)`,
          }}
        />

        {/* Chase-only corner flourishes. */}
        {rank >= 5 && (
          <>
            <Corner pos='left-2 top-2' accent={accent} />
            <Corner pos='right-2 top-2 rotate-90' accent={accent} />
            <Corner pos='bottom-2 left-2 -rotate-90' accent={accent} />
            <Corner pos='bottom-2 right-2 rotate-180' accent={accent} />
          </>
        )}

        {card.justPlayed === true && (
          <span className='absolute start-2 top-2 rounded-full bg-[#0d101a]/90 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-purple-200 uppercase ring-1 ring-purple-400/40'>
            Just played
          </span>
        )}

        {/* Name / rarity / count strip. */}
        <div className='absolute inset-x-0 bottom-0 p-3'>
          <p className={`line-clamp-2 leading-tight font-bold text-white ${s.name}`}>
            {card.heroName}
          </p>
          <div
            className={`mt-1 flex flex-wrap items-center justify-between gap-1 font-semibold tracking-wide uppercase ${s.meta}`}
          >
            {meta && <span style={{ color: meta.color }}>{meta.label}</span>}
            <span className='text-gray-400'>
              {card.itemCount} {card.itemCount === 1 ? 'item' : 'items'}
            </span>
          </div>
        </div>
      </div>
    </Link>
  )
}
