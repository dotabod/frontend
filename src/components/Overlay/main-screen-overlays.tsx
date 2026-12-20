import { FindMatch } from '@/components/Overlay/main/find-match'
import { AnimatedRankBadge } from '@/components/Overlay/rank/animated-rank-badge'
import { AnimatedWL } from '@/components/Overlay/wl/animated-wl'
import { Settings } from '@/lib/default-settings'
import type { blockType } from '@/lib/dev-consts'
import { useSettingEnabled } from '@/lib/hooks/use-setting-enabled'
import type { RankImageDetails, wlType } from '@/lib/hooks/use-socket'
import { useTransformRes } from '@/lib/hooks/use-transform-res'

import { RestrictFeature } from '../restrict-feature'

interface MainScreenOverlaysProps {
  block: blockType
  locale?: string | null
  wl: wlType
  rankImageDetails: RankImageDetails
}

export const MainScreenOverlays = ({
  block,
  locale,
  wl,
  rankImageDetails,
}: MainScreenOverlaysProps) => {
  const res = useTransformRes()
  const showQueueBlocker = useSettingEnabled(Settings.queueBlocker)

  if (block.type !== null) {
    return null
  }

  return (
    <>
      {showQueueBlocker && (
        <RestrictFeature feature='queueBlocker'>
          <FindMatch locale={locale} />
        </RestrictFeature>
      )}
      <div
        style={{
          height: res({ h: 61 }),
          top: 0,
          width: '100%',
        }}
        id='main-screen-overlay'
        className='absolute'
      >
        <div
          id='main-screen-wl-mmr-card'
          className='absolute flex h-full items-center justify-center space-x-2'
          style={{
            right: res({ w: 416 }),
            width: res({ w: 299 }),
          }}
        >
          <RestrictFeature feature='commandWL'>
            <AnimatedWL
              mainScreen
              className='relative flex h-full items-center'
              key='animate-wl-class-main'
              wl={wl}
            />
          </RestrictFeature>

          <RestrictFeature feature='showRankImage'>
            <AnimatedRankBadge
              mainScreen
              key='animate-rank-badge-class-main'
              className='relative h-full leading-none'
              rankImageDetails={rankImageDetails}
            />
          </RestrictFeature>
        </div>
      </div>
    </>
  )
}
