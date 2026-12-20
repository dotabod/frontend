import { m } from 'framer-motion'

import { Card } from '@/components/card'
import { Settings } from '@/lib/default-settings'
import type { blockType } from '@/lib/dev-consts'
import { useSettingEnabled } from '@/lib/hooks/use-setting-enabled'
import { useTransformRes } from '@/lib/hooks/use-transform-res'
import { motionProps } from '@/ui/utils'

export const SpectatorText = ({ block }: { block: blockType }) => {
  const res = useTransformRes({ returnInput: false })
  const isXL = useSettingEnabled(Settings['minimap-xl'])
  const isRight = useSettingEnabled(Settings.minimapRight)

  if (block?.type !== 'spectator') {
    return null
  }

  return (
    <m.div
      key='spectator-text'
      {...motionProps}
      className='absolute'
      id='spectator-text'
      style={{
        bottom: res({ h: isXL ? 300 : 260 }),
        ...(isRight ? { right: 0 } : { left: 0 }),
      }}
    >
      <Card
        style={{
          fontSize: res({
            w: 18,
          }),
        }}
      >
        {(block.matchId ?? 0) > 0 ? `Spectating match ${block.matchId}` : 'Spectating a match'}
      </Card>
    </m.div>
  )
}
