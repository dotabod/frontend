import { m } from 'framer-motion'
import type React from 'react'

import { usePlayerPosition } from '@/lib/hooks/use-overlay-positions'
import { useTransformRes } from '@/lib/hooks/use-transform-res'
import { motionProps } from '@/ui/utils'

export const PlayerTopbar = ({
  children,
  position,
}: {
  position: number
  children: React.ReactNode
}) => {
  const res = useTransformRes()
  const left = usePlayerPosition(position)

  return (
    <m.div
      key={`topbar-for-player-${left}`}
      {...motionProps}
      id={`topbar-for-player-${left}`}
      style={{
        left: left + res({ w: 15 }),
        maxHeight: res({ h: 100 }),
        top: res({ h: 65 }),
        width: res({ w: 62 }),
      }}
      className='absolute space-x-1 truncate text-center text-sm leading-none break-all whitespace-pre-wrap text-white/90'
    >
      {children}
    </m.div>
  )
}
