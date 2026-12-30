'use client'

import { clsx } from 'clsx'
import { domAnimation, LazyMotion } from 'framer-motion'
import { useParams } from 'next/navigation'
import { useEffect, useEffectEvent, useState } from 'react'
import type { EffectCallback } from 'react'
import { io } from 'socket.io-client'

import { useReloadWithoutSettings } from '@/components/Overlay/overlay-error'
import { AnimatedRankBadge } from '@/components/Overlay/rank/animated-rank-badge'
import { useOverlayRank } from '@/components/Overlay/rank/use-overlay-rank'
import { AnimatedWL } from '@/components/Overlay/wl/animated-wl'
import { RestrictFeature } from '@/components/restrict-feature'
import { Settings } from '@/lib/default-settings'
import { isDev } from '@/lib/dev-consts'
import { useOverlayPositions } from '@/lib/hooks/use-overlay-positions'
import { useSettingEnabled } from '@/lib/hooks/use-setting-enabled'
import type { WLRecord, wlType } from '@/lib/hooks/use-socket'
import { useTransformRes } from '@/lib/hooks/use-transform-res'
import { useUpdateSetting } from '@/lib/hooks/use-update-setting'
import { getRankImage } from '@/lib/ranks'
import type { RankType } from '@/lib/ranks'

const isMaintenanceMode = process.env.NEXT_PUBLIC_IS_IN_MAINTENANCE_MODE === 'true'

const WidgetPage = () => {
  const { userId } = useParams()
  const { error, mutate, original } = useUpdateSetting()
  const waitingForSettings = useReloadWithoutSettings({ error, original })
  const res = useTransformRes()
  const { wlPosition } = useOverlayPositions()
  const isRight = useSettingEnabled(Settings.minimapRight)
  const [wl, setWL] = useState<wlType>({
    records: [{ lose: 0, type: 'U', win: 0 }],
    statsDays: null,
  })
  const { rankImageDetails, setRankImageDetails } = useOverlayRank(original)
  const refreshSettings = useEffectEvent(mutate)
  const updateMedal = useEffectEvent((details: RankType) => {
    if (!isDev()) {
      setRankImageDetails(getRankImage(details))
    }
  })

  useEffect((): ReturnType<EffectCallback> => {
    if (isMaintenanceMode || userId === undefined || userId === '') {
      return
    }

    const socket = io(process.env.NEXT_PUBLIC_GSI_WEBSOCKET_URL, {
      auth: { token: userId },
    })

    socket.on(
      'update-wl',
      (
        records: WLRecord[],
        statsDays: number | null = null,
        statsDaysTotal: number | null = null,
      ) => {
        if (isDev()) {
          return
        }
        setWL({ records, statsDays, statsDaysTotal })
      },
    )

    socket.on('refresh-settings', () => {
      refreshSettings()
    })
    socket.on('update-medal', (details: RankType) => {
      updateMedal(details)
    })

    return () => {
      socket.off('update-wl')
      socket.off('refresh-settings')
      socket.off('update-medal')
      socket.disconnect()
    }
  }, [userId])

  // Without settings the card would show an empty record on stream.
  if (isMaintenanceMode || waitingForSettings) {
    return null
  }

  return (
    <LazyMotion features={domAnimation}>
      <div
        className={clsx('absolute flex items-end justify-end', isRight && 'justify-start!')}
        id='ingame-wl-mmr-card'
        style={{
          ...wlPosition,
          left: wlPosition.left ?? undefined,
          width: res({ w: 215 }),
        }}
      >
        <RestrictFeature feature='commandWL'>
          <AnimatedWL
            key='animate-wl-class'
            wl={wl}
            className={clsx('block', isRight && 'order-2')}
          />
        </RestrictFeature>

        <RestrictFeature feature='showRankImage'>
          <AnimatedRankBadge
            className={clsx('block', isRight && 'order-1')}
            key='animate-rank-badge-class'
            rankImageDetails={rankImageDetails}
          />
        </RestrictFeature>
      </div>
    </LazyMotion>
  )
}
export default WidgetPage
