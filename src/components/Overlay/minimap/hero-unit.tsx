import Image from 'next/image'

import type { MinimapUnitProps } from '@/lib/redux/store'

import { movingPosition } from './moving-position'

const HeroUnit = ({ data, team }: MinimapUnitProps) => {
  const isEnemy = data.teamP !== team
  const unitType = data.unitname
  const isBrewling = unitType.includes('brewmaster')

  const getBrewlingIcon = () => {
    if (isBrewling) {
      const regex = /brewmaster_(?<element>\w+)_\d+/u
      const match = regex.exec(unitType)
      const type = match?.groups?.element ?? 'unknown'
      return `/images/overlay/minimap/blocker/icons/units/${type}_brewling.png`
    }
    return ''
  }

  const heading = isBrewling ? undefined : -data.yaw

  return (
    <div
      className={`container-hero-unit ${unitType} ${isEnemy ? 'enemy' : ''} ${
        isBrewling ? 'brewling' : ''
      }`}
      style={movingPosition(data.xposP, data.yposP, heading)}
    >
      {isBrewling && (
        <Image
          unoptimized
          loading='eager'
          width={32}
          height={32}
          className={`icon ${isEnemy ? 'enemy' : ''}`}
          src={getBrewlingIcon()}
          alt={`Brewling icon for ${unitType}`}
        />
      )}
    </div>
  )
}

export default HeroUnit
