import { m } from 'framer-motion'

import { GameCountdown } from '@/components/Overlay/game-countdown'
import { useOverlayPositions } from '@/lib/hooks/use-overlay-positions'
import { useTransformRes } from '@/lib/hooks/use-transform-res'
import { motionProps } from '@/ui/utils'

import { RoshTimer } from './rosh-timer'

interface RoshCounterProps {
  color: string
  count: number
  duration: number
  onComplete: () => void
  paused: boolean
}

export const RoshCounter = ({ color, count, duration, onComplete, paused }: RoshCounterProps) => {
  const res = useTransformRes()
  const { roshPosition: style } = useOverlayPositions()

  return (
    <m.div key='rosh-counter' {...motionProps} style={style} className='rosh-timer absolute'>
      <GameCountdown key={duration} duration={duration} paused={paused} onComplete={onComplete}>
        {(remaining) => (
          <>
            <svg
              aria-hidden
              viewBox='0 0 55 55'
              width={42}
              height={42}
              className='absolute'
              style={{ left: 5, top: 8, zIndex: 30 }}
            >
              <circle
                cx='27.5'
                cy='27.5'
                r='26'
                fill='none'
                stroke={color === 'red' ? '#ff0000' : '#a39800'}
                strokeLinecap='round'
                strokeWidth='3'
                pathLength='100'
                strokeDasharray='100'
                strokeDashoffset={100 * (1 - Math.min(1, remaining / duration))}
                transform='rotate(-90 27.5 27.5)'
                className={paused ? undefined : 'motion-safe:transition-[stroke-dashoffset]'}
              />
            </svg>
            <RoshTimer
              minutes={Math.floor(remaining / 60)}
              seconds={remaining % 60}
              res={res}
              color={color}
              roshanCount={count}
            />
          </>
        )}
      </GameCountdown>
    </m.div>
  )
}
