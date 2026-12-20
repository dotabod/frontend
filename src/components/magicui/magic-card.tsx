'use client'

import { clsx } from 'clsx'
import type { MouseEvent, ReactNode } from 'react'

import { cancelCardMove, moveCard } from '@/lib/card-pointer'

interface MagicCardProps {
  children: ReactNode
  className?: string
  gradientSize?: number
  gradientColor?: string
}

const moveGlow = (card: HTMLElement, x: number, y: number) => {
  const glow = card.lastElementChild
  if (glow instanceof HTMLElement) {
    glow.style.transform = `translate3d(${x}px, ${y}px, 0)`
  }
}

const followPointer = (event: MouseEvent<HTMLDivElement>) => {
  moveCard(event, moveGlow)
}

export const MagicCard = ({
  children,
  className = '',
  gradientSize = 200,
  gradientColor = '#262626',
}: MagicCardProps) => (
  <div
    className={clsx('group relative flex size-full overflow-hidden', className)}
    onMouseMove={followPointer}
    onMouseLeave={(event) => {
      cancelCardMove(event.currentTarget)
    }}
  >
    <div className='pointer-events-none relative z-20 w-full'>{children}</div>
    <div
      aria-hidden
      className='pointer-events-none absolute opacity-0 transition-opacity duration-300 group-hover:opacity-100'
      style={{
        background: `radial-gradient(${gradientSize}px circle, ${gradientColor}, transparent 100%)`,
        height: gradientSize * 2,
        left: -gradientSize,
        top: -gradientSize,
        width: gradientSize * 2,
      }}
    />
  </div>
)
