import { useState } from 'react'

import { useIsDevMode } from '@/lib/hooks/use-is-dev-mode'

export interface RoshanState {
  minS: number
  maxS: number
  count: number
}

export interface AegisState {
  expireS: number
  playerId: number | null
}

export const useRoshan = () => {
  const isDevMode = useIsDevMode()
  const [roshan, setRoshan] = useState<RoshanState>(() =>
    isDevMode ? { count: 1, maxS: 480, minS: 480 } : { count: 0, maxS: 0, minS: 0 },
  )
  return { roshan, setRoshan }
}

export const useAegis = () => {
  const isDevMode = useIsDevMode()
  const [aegis, setAegis] = useState<AegisState>(() =>
    isDevMode ? { expireS: 300, playerId: 5 } : { expireS: 0, playerId: null },
  )
  return { aegis, setAegis }
}
