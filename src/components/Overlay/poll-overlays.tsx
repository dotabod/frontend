import { AnimatePresence } from 'framer-motion'
import type { Dispatch, SetStateAction } from 'react'

import { PollOverlay } from '@/components/Overlay/poll-overlay'
import type { PollData } from '@/components/Overlay/poll-overlay'
import { Settings } from '@/lib/default-settings'
import { useSettingEnabled } from '@/lib/hooks/use-setting-enabled'
import type { BetData } from '@/lib/hooks/use-socket'
import { useTransformRes } from '@/lib/hooks/use-transform-res'

import { WinProbability } from './win-probability'

interface PollOverlaysProps {
  providerAccountId?: string
  pollData: PollData | null | undefined
  betData: BetData | null
  radiantWinChance: { value: number; time: number; visible: boolean } | null | undefined
  setPollData: Dispatch<SetStateAction<PollData | null>>
  setBetData: Dispatch<SetStateAction<BetData | null>>
}

export const PollOverlays = ({
  providerAccountId,
  pollData,
  betData,
  radiantWinChance,
  setPollData,
  setBetData,
}: PollOverlaysProps) => {
  const res = useTransformRes()
  const isEnabled = useSettingEnabled(Settings.livePolls)
  const isWinProbEnabled = useSettingEnabled(Settings.winProbabilityOverlay)

  if (!isEnabled || (!pollData && !betData && !isWinProbEnabled)) {
    return null
  }

  return (
    <div
      className='absolute'
      id='poll-and-bet-overlay'
      style={{
        right: res({ w: 1920 / 2 - 200 }),
        top: res({ h: 115 }),
        width: res({ w: 400 }),
        zIndex: 1,
      }}
    >
      <AnimatePresence key='poll-primary'>
        {isWinProbEnabled && radiantWinChance && (
          <WinProbability radiantWinChance={radiantWinChance} />
        )}
        {pollData && (
          <PollOverlay
            providerAccountId={providerAccountId}
            key='poll-overlay'
            endDate={pollData.endDate}
            title={pollData.title}
            choices={pollData.choices}
            onComplete={() => {
              setPollData(null)
            }}
          />
        )}
        {betData && (
          <PollOverlay
            providerAccountId={providerAccountId}
            key='bet-overlay'
            endDate={betData.endDate}
            title={betData.title}
            choices={betData.outcomes}
            onComplete={() => {
              setBetData(null)
            }}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
