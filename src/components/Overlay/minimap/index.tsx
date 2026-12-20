import { clsx } from 'clsx'
import type { CSSProperties } from 'react'
import { useSelector } from 'react-redux'

import { Settings } from '@/lib/default-settings'
import type { blockType } from '@/lib/dev-consts'
import { useSettingEnabled, useSettingValue } from '@/lib/hooks/use-setting-enabled'
import {
  selectBuildings,
  selectCouriers,
  selectCreeps,
  selectHasBrewlings,
  selectHeroes,
  selectHeroUnits,
  selectIsPreview,
  selectMainHero,
  selectSettings,
} from '@/lib/redux/store'

import Building from './building'
import Courier from './courier'
import Creep from './creep'
import Hero from './hero'
import HeroUnit from './hero-unit'

type LayerProps = Pick<blockType, 'team'>
type MinimapState = Parameters<typeof selectSettings>[0]
const selectBackgroundHidden = (state: MinimapState) => Boolean(selectSettings(state)?.bg_hidden)
const selectDisplay = (state: MinimapState) => selectSettings(state)?.hero_display

// A full snapshot can repeat the same buildings even while every unit is moving.
// Compare only the fields drawn by Building. Team and zoom are separate props.
const sameBuildings = (
  previous: ReturnType<typeof selectBuildings>,
  next: ReturnType<typeof selectBuildings>,
) =>
  previous === next ||
  (previous.length === next.length &&
    previous.every((building, index) => {
      const other = next[index]
      if (building.xposP !== other.xposP || building.yposP !== other.yposP) {
        return false
      }
      return (
        building.image === other.image &&
        building.teamP === other.teamP &&
        building.unitname === other.unitname
      )
    }))

// Older feeds supply anonymous dots. Reuse their drawing slots when there is no id.
const dotKey = (entity: { id?: number }, slot: number) => entity.id ?? `slot-${slot}`

// Each socket event replaces a single layer. Subscribe there so that moving a
// creep never has to reconcile the buildings, couriers or hero icons.
const Buildings = ({ team, isXL }: LayerProps & { isXL: boolean }) => {
  const buildings = useSelector(selectBuildings, sameBuildings)
  return (
    <>
      {buildings.map((building) => (
        <Building
          team={team}
          isXL={isXL}
          data={building}
          key={`${building.image}-${building.xposP}-${building.yposP}-${building.unitname}`}
        />
      ))}
    </>
  )
}

const Creeps = ({ team }: LayerProps) => {
  const creeps = useSelector(selectCreeps)
  return (
    <>
      {creeps.map((creep, index) => (
        <Creep team={team} data={creep} key={dotKey(creep, index)} />
      ))}
    </>
  )
}

const Heroes = ({ team }: LayerProps) => {
  const heroes = useSelector(selectHeroes)
  const hasBrewlings = useSelector(selectHasBrewlings)
  const mainHero = useSelector(selectMainHero)
  const display = useSelector(selectDisplay)
  const displayType = display === 'custom' || display === 'default' ? display : 'icon'
  return (
    <>
      {heroes.map((hero, index) => (
        <Hero
          team={team}
          data={hero}
          key={`${hero.name}-${dotKey(hero, index)}`}
          hasBrewlings={hasBrewlings}
          mainHero={mainHero}
          displayType={displayType}
        />
      ))}
    </>
  )
}

const HeroUnits = ({ team }: LayerProps) => {
  const units = useSelector(selectHeroUnits)
  return (
    <>
      {units.map((unit, index) => (
        <HeroUnit team={team} data={unit} key={`${unit.unitname}-${dotKey(unit, index)}`} />
      ))}
    </>
  )
}

const Couriers = ({ team }: LayerProps) => {
  const couriers = useSelector(selectCouriers)
  return (
    <>
      {couriers.map((courier, index) => (
        <Courier team={team} data={courier} key={dotKey(courier, index)} />
      ))}
    </>
  )
}

const Minimap = ({ block }: { block: blockType }) => {
  const isSimple = useSettingEnabled(Settings['minimap-simple'])
  const isXL = useSettingEnabled(Settings['minimap-xl'])
  const isRight = useSettingEnabled(Settings.minimapRight)
  const fogOpacity = useSettingValue(Settings['minimap-opacity'])

  const isPreview = useSelector(selectIsPreview)
  const backgroundHidden = useSelector(selectBackgroundHidden)
  const fogStyle: CSSProperties & { '--minimap-opacity': number } = {
    '--minimap-opacity': fogOpacity,
  }

  return (
    <div className={clsx('wrapper-minimap', { preview: isPreview, right: isRight, xl: isXL })}>
      <div
        className={clsx('container-minimap', {
          hidden: backgroundHidden,
          preview: isPreview,
          right: isRight,
          simple: isSimple,
          xl: isXL,
        })}
      >
        <div className='fog' style={fogStyle} />

        <Buildings team={block.team} isXL={isXL} />
        <Creeps team={block.team} />
        <Heroes team={block.team} />
        <HeroUnits team={block.team} />
        <Couriers team={block.team} />
      </div>
    </div>
  )
}

export default Minimap
