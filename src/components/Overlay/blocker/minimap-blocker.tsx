import { m } from 'framer-motion'
import Image from 'next/image'
import { useSelector } from 'react-redux'

import { Settings } from '@/lib/default-settings'
import type { blockType } from '@/lib/dev-consts'
import { useOverlayPositions } from '@/lib/hooks/use-overlay-positions'
import { useSettingEnabled, useSettingValue } from '@/lib/hooks/use-setting-enabled'
import { useTransformRes } from '@/lib/hooks/use-transform-res'
import { selectStatus } from '@/lib/redux/store'
import { motionProps } from '@/ui/utils'

import Minimap from '../minimap'

const OriginalMinimapBlocker = () => {
  const isSimple = useSettingEnabled(Settings['minimap-simple'])
  const isXL = useSettingEnabled(Settings['minimap-xl'])
  const opacityLevel = useSettingValue(Settings['minimap-opacity'])
  const res = useTransformRes({ returnInput: false })

  return (
    <Image
      id='minimap-blocker'
      unoptimized
      preload
      alt='minimap blocker'
      width={res({ w: isXL ? 280 : 244 })}
      height={res({ h: isXL ? 280 : 244 })}
      src={`/images/overlay/minimap/741-${isSimple ? 'Simple' : 'Complex'}-${
        isXL ? 'X' : ''
      }Large-AntiStreamSnipeMap.webp`}
      style={{
        opacity: opacityLevel ?? 0.7,
      }}
    />
  )
}

export const MinimapBlocker = ({
  betaTester,
  block,
}: {
  betaTester?: boolean
  block: blockType
}) => {
  const isEnabled = useSettingEnabled(Settings['minimap-blocker'])

  const { minimapPosition } = useOverlayPositions()
  const status = useSelector(
    (state: Parameters<typeof selectStatus>[0]) => selectStatus(state)?.active,
  )

  const shouldBlockMap = isEnabled && block.type === 'playing'
  if (!shouldBlockMap) {
    return null
  }

  return (
    <m.div key='minimap-blocker' {...motionProps} style={minimapPosition} className='absolute'>
      {status === true && betaTester === true ? (
        <Minimap block={block} />
      ) : (
        <OriginalMinimapBlocker />
      )}
    </m.div>
  )
}
