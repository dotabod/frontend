import { Suspense } from 'react'

import { PlayerTopbar } from '@/components/Overlay/player-topbar'
import { Settings } from '@/lib/default-settings'
import type { blockType } from '@/lib/dev-consts'
import { useSettingEnabled } from '@/lib/hooks/use-setting-enabled'

import { CountryFlag } from './country-flag'

export interface NotablePlayer {
  heroId: number
  account_id: number
  position: number
  heroName: string
  name: string
  image?: string
  isMe: boolean
  country_code?: string
}

export const NotablePlayers = ({
  players,
  block,
}: {
  players: NotablePlayer[] | null
  block: blockType
}) => {
  const isEnabled = useSettingEnabled(Settings.notablePlayersOverlay)
  const showFlags = useSettingEnabled(Settings.notablePlayersOverlayFlags)

  if (!isEnabled || !['spectator', 'playing'].includes(block.type ?? '')) {
    return null
  }

  return (
    <div id='notable-players'>
      {(players ?? []).map((player) => (
        <PlayerTopbar key={player.position} position={player.position}>
          <div className='flex flex-col items-center'>
            {showFlags && (
              <div style={{ height: 22.5 }}>
                {player.country_code !== undefined && player.country_code.length > 0 && (
                  <Suspense fallback={null}>
                    <CountryFlag code={player.country_code} />
                  </Suspense>
                )}
              </div>
            )}

            <div className='font-outline-2 pb-1'>{player.name}</div>
          </div>
        </PlayerTopbar>
      ))}
    </div>
  )
}
