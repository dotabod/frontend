import { m } from 'framer-motion'
import { useEffect, useState } from 'react'
import { zeroPad } from 'react-countdown'

import { Settings } from '@/lib/default-settings'
import { useSettingValue } from '@/lib/hooks/use-setting-enabled'
import type { TransformRes } from '@/lib/hooks/use-transform-res'
import { motionProps } from '@/ui/utils'

export const MatchTimer = ({ res }: { res: TransformRes }) => {
  const [duration, setDuration] = useState(0)
  const findMatchText = useSettingValue(Settings.queueBlockerFindMatchText)

  useEffect(() => {
    const timer = setInterval(() => {
      setDuration((previous) => previous + 1)
    }, 1000)

    return () => {
      clearInterval(timer)
    }
  }, [])

  const minutes = Math.floor(duration / 60)
  const seconds = duration % 60

  return (
    <m.div
      key='match-counter'
      {...motionProps}
      style={{
        bottom: res({ h: 72 }),
        height: res({ h: 24 }),
        right: res({ w: 15 }),
        width: res({ w: 469 }),
      }}
      id='match-timer'
      className='match-timer absolute flex space-x-4'
    >
      <span className='pt-1 align-bottom font-[Radiance] text-base font-thin tracking-wide text-[#99dfee] uppercase'>
        {findMatchText}
      </span>
      <span className='align-bottom font-[Radiance] text-base font-thin tracking-[1px] text-white transition-opacity duration-[0.3s] ease-[ease-in]'>
        {minutes}:{zeroPad(seconds)}
      </span>
    </m.div>
  )
}
