import Image from 'next/image'

import type { MinimapUnitProps } from '@/lib/redux/store'

import { movingPosition } from './moving-position'

const Courier = ({ data, team }: MinimapUnitProps) => {
  const isEnemy = data.teamP !== team
  const hasIcon = data.image !== 'plaincircle'
  const isFlying = data.image.includes('flying')

  const icon = isFlying
    ? '/images/overlay/minimap/blocker/icons/courier/radiant_flying.png'
    : '/images/overlay/minimap/blocker/icons/courier/radiant.png'

  return (
    <div
      className={`container-courier ${isEnemy ? 'enemy' : ''}`}
      style={movingPosition(data.xposP, data.yposP)}
    >
      {hasIcon && (
        <Image
          unoptimized
          loading='eager'
          width={16}
          height={16}
          className={`icon ${isFlying ? 'flying' : ''}`}
          src={icon}
          alt='courier'
        />
      )}
    </div>
  )
}

export default Courier
