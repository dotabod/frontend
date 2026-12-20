import type { ReactNode } from 'react'

import { useWindowSize } from '@/lib/hooks/use-window-size'

// The game's HUD has a fixed 1920 × 1080 design area. Edge-anchored layers
// extend to the full viewport on ultrawide displays. Both use the same scale.
export const OverlayViewport = ({ children }: { children: ReactNode }) => {
  const { width, height } = useWindowSize()
  const scale = Math.min(width / 1920, height / 1080)
  const style = {
    '--overlay-scale': scale,
    '--overlay-width': `${Math.max(1920, (width / height) * 1080)}px`,
    display: 'contents',
  }

  return <div style={style}>{children}</div>
}
