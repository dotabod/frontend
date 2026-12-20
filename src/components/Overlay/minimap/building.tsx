import Image from 'next/image'
import { useState } from 'react'

import type { MinimapUnitProps } from '@/lib/redux/store'

const Building = ({ data, team, isXL }: MinimapUnitProps & { isXL: boolean }) => {
  const [imageError, setImageError] = useState(false)
  const isEnemy = data.teamP !== team

  if (!data.image || imageError) {
    return null
  }

  const handleImageError = () => {
    setImageError(true)
  }

  const buildingType = () => {
    const { image, unitname } = data
    if (image === 'miscbuilding') {
      return unitname === 'watch_tower' ? 'outpost' : 'filler'
    }
    return image
      .replace('45', '')
      .replace('90', '')
      .replace('range', '')
      .replace('melee', '')
      .replace('top', '')
      .replace('mid', '')
      .replace('bottom', '')
      .replace('_', '')
  }

  const type = buildingType()
  const image = data.image.replaceAll(/sword|shield/gu, 'miscbuilding')

  return (
    <div
      className={`container-building ${isXL ? 'xl' : ''}`}
      style={{ bottom: data.yposP, left: data.xposP }}
    >
      <Image
        unoptimized
        loading='eager'
        width={32}
        height={32}
        className={`icon ${type}`}
        src={`/images/overlay/minimap/blocker/icons/buildings/${
          isEnemy ? 'enemy_' : ''
        }${image}.png`}
        alt={`${isEnemy ? 'Enemy' : 'Friendly'} ${type} building`}
        onError={handleImageError}
        style={{ display: 'block' }}
      />
    </div>
  )
}

export default Building
