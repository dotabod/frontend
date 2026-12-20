import { useRouter } from 'next/router'
import { useEffect } from 'react'

import { Settings } from '@/lib/default-settings'
import type { blockType } from '@/lib/dev-consts'
import { useSettingEnabled, useSettingValue } from '@/lib/hooks/use-setting-enabled'

declare global {
  interface Window {
    obsstudio?: {
      getCurrentScene?: (callback: (scene?: { name: string }) => void) => void
      setCurrentScene?: (name: string) => void
    }
  }
}

export const useOBS = ({ connected, block }: { connected: boolean; block: blockType }) => {
  const router = useRouter()
  const { userId } = router.query

  const hasSceneSwitcher = useSettingEnabled(Settings['obs-scene-switcher'])

  const minimapName = useSettingValue(Settings['obs-minimap'])
  const picksName = useSettingValue(Settings['obs-picks'])
  const dcName = useSettingValue(Settings['obs-dc'])

  useEffect(() => {
    const obs = window.obsstudio
    const enabled = connected && hasSceneSwitcher && Boolean(userId?.length)
    let cancelled = false
    if (enabled && obs?.setCurrentScene) {
      obs.getCurrentScene?.((scene) => {
        if (cancelled) {
          return
        }
        if (block.type === 'playing') {
          obs.setCurrentScene?.(minimapName)
        } else if (
          block.type === 'picks' ||
          block.type === 'strategy' ||
          block.type === 'strategy-2'
        ) {
          obs.setCurrentScene?.(picksName)
        } else if (scene && [minimapName, picksName, dcName].includes(scene.name)) {
          // Keep a custom scene when the streamer has switched games.
          obs.setCurrentScene?.(dcName)
        }
      })
    }
    return () => {
      cancelled = true
    }
  }, [connected, block.type, userId, hasSceneSwitcher, minimapName, picksName, dcName])
}
