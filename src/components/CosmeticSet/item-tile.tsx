import { ArrowUpRight } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'

import { formatSlot, hexA, initials, marketUrl, rarityOf } from './cosmetics'
import type { CosmeticItem } from './cosmetics'

export const ItemTile = ({
  item,
  featured = false,
}: {
  item: CosmeticItem
  featured?: boolean
}) => {
  const href = marketUrl(item)
  const r = rarityOf(item)
  const accent = r?.color

  const icon = item.icon ?? ''
  const opacity = featured ? 0.55 : 0.3
  const borderColor = accent === undefined ? 'rgba(255, 255, 255, 0.1)' : hexA(accent, opacity)

  const inner = (
    <div
      className={`group/tile relative flex h-full flex-col overflow-hidden rounded-xl border bg-[#151927] transition-[transform,border-color] duration-200 ease-out hover:-translate-y-0.5 ${
        featured ? 'p-4' : 'p-3'
      }`}
      style={{ borderColor }}
    >
      {/* Rarity glow + crisp inner ring. Always on for featured tiles, on hover for the rest. */}
      {accent !== undefined && (
        <span
          aria-hidden
          className={`pointer-events-none absolute inset-0 rounded-xl transition-opacity duration-200 ${
            featured ? 'opacity-100' : 'opacity-0 group-hover/tile:opacity-100'
          }`}
          style={{
            boxShadow: `inset 0 0 0 1px ${hexA(accent, 0.9)}, 0 0 28px ${hexA(accent, 0.18)}`,
          }}
        />
      )}
      <div
        className={`relative mb-3 flex items-center justify-center overflow-hidden rounded-lg bg-black/40 ${
          featured ? 'aspect-[16/10]' : 'aspect-[4/3]'
        }`}
        style={
          icon === '' && accent !== undefined
            ? {
                background: `radial-gradient(circle at 50% 42%, ${hexA(accent, 0.14)}, rgba(0,0,0,0.4) 70%)`,
              }
            : undefined
        }
      >
        {icon.length > 0 ? (
          <Image
            fill
            unoptimized
            sizes={
              featured
                ? '(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw'
                : '(min-width: 1280px) 20vw, (min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw'
            }
            src={icon}
            alt={item.name}
            loading='lazy'
            className='max-h-full max-w-full object-scale-down'
          />
        ) : (
          <span
            aria-hidden
            className={`font-bold tracking-wide select-none ${featured ? 'text-4xl' : 'text-2xl'}`}
            style={{ color: accent === undefined ? 'rgb(107 114 128)' : hexA(accent, 0.85) }}
          >
            {initials(item.name)}
          </span>
        )}
      </div>

      <div className='flex items-start justify-between gap-2'>
        <div className='min-w-0'>
          <p className={`font-medium break-words text-white ${featured ? 'text-base' : 'text-sm'}`}>
            {item.name}
          </p>
          <p className='mt-0.5 text-xs text-gray-400'>{formatSlot(item.slot)}</p>
        </div>
        {href !== null && (
          <ArrowUpRight
            size={16}
            aria-hidden
            className='mt-0.5 flex-shrink-0 text-gray-400 transition-colors group-hover/tile:text-purple-300'
          />
        )}
      </div>

      {r && (
        <span
          className='mt-3 text-[11px] font-semibold tracking-wider uppercase'
          style={{ color: r.color }}
        >
          {r.label}
        </span>
      )}
    </div>
  )

  if (href === null) {
    return inner
  }

  return (
    <Link
      href={href}
      target='_blank'
      rel='noopener noreferrer'
      className='block h-full rounded-xl focus-visible:ring-2 focus-visible:ring-purple-400 focus-visible:outline-none'
    >
      {inner}
    </Link>
  )
}
