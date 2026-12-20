import Image from 'next/image'

import type { MinimapUnitProps } from '@/lib/redux/store'

import { movingPosition } from './moving-position'

interface HeroProps extends MinimapUnitProps {
  hasBrewlings: boolean
  mainHero: string
  displayType: string
}

const Hero = ({ data, team, hasBrewlings, mainHero, displayType }: HeroProps) => {
  const isEnemy = data.teamP !== team
  const isIllusion = data.image === 'heroimage' || data.image === 'enemyimage'
  const isBrewmaster = data.name === 'brewmaster'

  const rotation = {
    transform: `rotate(${data.yaw * -1}deg)`,
  }

  const pointerIcon = isEnemy
    ? '/images/overlay/minimap/blocker/icons/arrows/enemy-pointer.png'
    : '/images/overlay/minimap/blocker/icons/arrows/hero-pointer.png'

  let heroIcon: string
  if (displayType === 'default') {
    if (isEnemy) {
      heroIcon = '/images/overlay/minimap/blocker/icons/arrows/enemy.png'
    } else if (data.name === mainHero) {
      heroIcon = '/images/overlay/minimap/blocker/icons/arrows/hero-main.png'
    } else {
      heroIcon = '/images/overlay/minimap/blocker/icons/arrows/hero.png'
    }
  } else {
    heroIcon = `https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/heroes/icons/${data.name}.png`
  }

  return (
    <div className={`container-hero ${displayType}`} style={movingPosition(data.xposP, data.yposP)}>
      {!(isBrewmaster && hasBrewlings) && (
        <>
          {displayType === 'custom' && (
            <Image
              unoptimized
              loading='eager'
              width={32}
              height={32}
              title={data.name}
              alt='hero icon'
              className={['pointer', isEnemy ? 'enemy' : '', isIllusion ? 'illusion' : ''].join(
                ' ',
              )}
              style={rotation}
              src={pointerIcon}
            />
          )}
          <Image
            unoptimized
            loading='eager'
            width={32}
            height={32}
            title={data.name}
            alt='hero icon'
            className={['icon', isEnemy ? 'enemy' : '', isIllusion ? 'illusion' : ''].join(' ')}
            style={displayType === 'default' ? rotation : {}}
            src={heroIcon}
          />
        </>
      )}
    </div>
  )
}
export default Hero
