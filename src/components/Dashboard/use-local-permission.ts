import { useEffect, useEffectEvent, useState } from 'react'

import { queryLnaPermission, shouldCheckLna } from '@/lib/lna'
import type { LnaPermissionState } from '@/lib/lna'
import { useTrack } from '@/lib/track'

const readPermission = async (): Promise<LnaPermissionState> =>
  shouldCheckLna() ? await queryLnaPermission() : 'unsupported'

// Wait for permission before opening a socket or starting the installer. Analytics
// preferences can change independently of this browser permission.
export const useLocalPermission = (client: 'installer' | 'obs') => {
  const [permission, setPermission] = useState<LnaPermissionState | null>(null)
  const track = useTrack()
  const report = useEffectEvent((state: LnaPermissionState) => {
    if (state !== 'unsupported') {
      const prefix = client === 'obs' ? 'lna/obs_status_' : 'lna/status_'
      track(prefix + (state === 'prompt' ? 'prompt_shown' : state))
    }
  })

  useEffect(() => {
    let active = true
    const check = async () => {
      const state = await readPermission()
      if (active) {
        setPermission(state)
        report(state)
      }
    }
    void check()
    return () => {
      active = false
    }
  }, [])

  return permission
}
