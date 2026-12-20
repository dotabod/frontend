import { AegisTimer } from '@/components/Overlay/aegis/aegis-timer'
import { GameCountdown } from '@/components/Overlay/game-countdown'
import { PlayerTopbar } from '@/components/Overlay/player-topbar'
import { Settings } from '@/lib/default-settings'
import type { blockType } from '@/lib/dev-consts'
import type { AegisState } from '@/lib/hooks/rosh'
import { useSettingEnabled } from '@/lib/hooks/use-setting-enabled'
import { useTransformRes } from '@/lib/hooks/use-transform-res'

interface AnimatedAegisProps {
  block: blockType
  aegis: AegisState
  paused: boolean
  onComplete: () => void
}

export const AnimatedAegis = ({ aegis, paused, onComplete, block }: AnimatedAegisProps) => {
  const res = useTransformRes()
  const isEnabled = useSettingEnabled(Settings.aegis)

  if (!isEnabled || block.type !== 'playing' || aegis.expireS <= 0) {
    return null
  }

  return (
    <PlayerTopbar position={aegis.playerId ?? 0}>
      <GameCountdown
        key={aegis.expireS}
        duration={aegis.expireS}
        onComplete={onComplete}
        paused={paused}
      >
        {(remaining) => (
          <AegisTimer minutes={Math.floor(remaining / 60)} seconds={remaining % 60} res={res} />
        )}
      </GameCountdown>
    </PlayerTopbar>
  )
}
