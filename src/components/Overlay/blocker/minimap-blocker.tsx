import { motion } from 'framer-motion'
import Image from 'next/image'
import { useSelector } from 'react-redux'

import { Settings } from '@/lib/default-settings'
import type { blockType } from '@/lib/dev-consts'
import { useOverlayPositions } from '@/lib/hooks/use-overlay-positions'
import { useSettingEnabled } from '@/lib/hooks/use-setting-enabled'
import { useTransformRes } from '@/lib/hooks/use-transform-res'
import { useUpdateSetting } from '@/lib/hooks/use-update-setting'
import { selectStatus } from '@/lib/redux/store'
import { motionProps } from '@/ui/utils'

import Minimap from '../minimap'

const OriginalMinimapBlocker = ({ block: _block }: { block: blockType }) => {
  const isSimple = useSettingEnabled(Settings['minimap-simple'])
  const isXL = useSettingEnabled(Settings['minimap-xl'])
  const { data: opacityLevel } = useUpdateSetting<number>(Settings['minimap-opacity'])
  const res = useTransformRes({ returnInput: false })

  return (
    <Image
      id='minimap-blocker'
      unoptimized
      priority
      alt='minimap blocker'
      width={
        isXL
          ? res({
              w: 280,
            })
          : res({
              w: 244,
            })
      }
      height={
        isXL
          ? res({
              h: 280,
            })
          : res({
              h: 244,
            })
      }
      src={`/images/overlay/minimap/741-${isSimple ? 'Simple' : 'Complex'}-${
        isXL ? 'X' : ''
      }Large-AntiStreamSnipeMap.png`}
      style={{
        opacity: opacityLevel ?? 0.7,
      }}
    />
  )
}

export const MinimapBlocker = ({ block }: { block: blockType }) => {
  const isEnabled = useSettingEnabled(Settings['minimap-blocker'])

  const { minimapPosition } = useOverlayPositions()
  const { original } = useUpdateSetting()
  const status = useSelector(selectStatus)?.active

  const shouldBlockMap = isEnabled && block.type === 'playing'
  if (!shouldBlockMap) {
    return null
  }

  return (
    <motion.div
      key='minimap-blocker'
      {...motionProps}
      style={{
        ...minimapPosition,
        left: minimapPosition.left ?? undefined,
        right: minimapPosition.right ?? undefined,
      }}
      className='absolute'
    >
      {status && original?.beta_tester ? (
        <Minimap block={block} />
      ) : (
        <OriginalMinimapBlocker block={block} />
      )}
    </motion.div>
  )
}
