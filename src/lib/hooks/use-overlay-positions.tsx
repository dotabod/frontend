import { Settings } from '@/lib/default-settings'
import { useSettingEnabled } from '@/lib/hooks/use-setting-enabled'
import { useTransformRes } from '@/lib/hooks/use-transform-res'

interface Position {
  bottom: number
  left: number | null
  right: number | null
}

export const usePlayerPosition = (slot: number) => {
  const res = useTransformRes()
  // Five 62 px slots per side. The right-hand row starts 513 px later.
  const rowOffset = slot >= 5 ? 513 : 0
  return res({ w: 472 + ((slot % 5) + 1) * 62 + rowOffset })
}

export const useOverlayPositions = () => {
  const res = useTransformRes({ returnInput: false })

  const isSimple = useSettingEnabled(Settings['minimap-simple'])
  const isXL = useSettingEnabled(Settings['minimap-xl'])
  const isRight = useSettingEnabled(Settings.minimapRight)
  const isBp = useSettingEnabled(Settings.battlepass)

  const wlPosition: Position & { fontSize: number } = {
    bottom: 0,
    fontSize: res({ w: 18 }),
    left: null,
    right: res({ w: 311 }),
  }

  const roshPosition: Position = {
    bottom: res({ h: 100 }),
    left: isXL ? res({ w: isSimple ? 280 : 285 }) : res({ w: isSimple ? 243 : 250 }),
    right: null,
  }

  const minimapPosition: Position = {
    bottom: 0,
    left: 0,
    right: null,
  }

  if (isBp) {
    minimapPosition.bottom += res({ h: 9 })
    if (minimapPosition.left === null) {
      minimapPosition.left = res({ w: 9 })
    } else {
      minimapPosition.left += res({ w: 9 })
    }
    roshPosition.left = isXL ? res({ w: 290 }) : res({ w: 255 })
  }

  if (isRight) {
    roshPosition.right = roshPosition.left ?? 0
    roshPosition.left = null

    minimapPosition.right = minimapPosition.left ?? 0
    minimapPosition.left = null

    wlPosition.left = wlPosition.right ?? 0
    wlPosition.right = null

    if (isBp && minimapPosition.right !== null) {
      minimapPosition.right += res({ w: -3 })
      minimapPosition.bottom += res({ h: -5 })
    }
  }
  return {
    minimapPosition: {
      ...minimapPosition,
      left: minimapPosition.left ?? undefined,
      right: minimapPosition.right ?? undefined,
    },
    roshPosition: {
      ...roshPosition,
      left: roshPosition.left ?? undefined,
      right: roshPosition.right ?? undefined,
    },
    wlPosition: {
      ...wlPosition,
      left: wlPosition.left ?? undefined,
      right: wlPosition.right ?? undefined,
    },
  }
}
