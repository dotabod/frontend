import type { ReactNode } from 'react'

import { MagicCard } from './magic-card'

const BentoGrid = ({ children }: { children: ReactNode }) => (
  <div className='grid gap-5 md:grid-cols-2 xl:grid-cols-3'>{children}</div>
)

interface BentoGridItemProps {
  name: ReactNode
  background: ReactNode
  description: ReactNode
  cta?: ReactNode
}

const BentoCard = ({ name, background, description, cta }: BentoGridItemProps) => (
  <article className='min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-gray-900'>
    <MagicCard gradientColor='var(--color-gray-800)'>
      <div className='flex h-full flex-col gap-4 p-5 sm:p-6'>
        <div className='flex min-h-9 items-center justify-between gap-2'>
          <h3 className='m-0! text-lg leading-6 font-semibold! tracking-tight text-white'>
            {name}
          </h3>
          {cta !== undefined && cta !== null && cta !== false && (
            <div className='pointer-events-auto shrink-0'>{cta}</div>
          )}
        </div>
        <div className='text-sm leading-relaxed text-pretty text-gray-300'>{description}</div>
        <div className='mt-auto rounded-xl bg-gray-950/75 p-4 leading-5'>{background}</div>
      </div>
    </MagicCard>
  </article>
)

export { BentoCard, BentoGrid, type BentoGridItemProps }
