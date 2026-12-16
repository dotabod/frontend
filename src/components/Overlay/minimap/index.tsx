import type { CSSProperties } from 'react'
import { useSelector } from 'react-redux'

import { Settings } from '@/lib/default-settings'
import type { blockType } from '@/lib/dev-consts'
import { useSettingEnabled } from '@/lib/hooks/use-setting-enabled'
import { useUpdateSetting } from '@/lib/hooks/use-update-setting'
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
  const display = useSelector(selectSettings)?.hero_display
  const displayType = display === 'custom' || display === 'default' ? display : 'icon'
  return (
    <>
      {heroes.map((hero, index) => (
        <Hero
          team={team}
          data={hero}
          key={`${hero.name}-${index}`}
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
        <HeroUnit team={team} data={unit} key={`${unit.unitname}-${index}`} />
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
  const { data: fogOpacity } = useUpdateSetting<number>(Settings['minimap-opacity'])

  const isPreview = useSelector(selectIsPreview)
  const settings = useSelector(selectSettings)

  return (
    <div
      className={[wrapper, isXL ? xl : '', isPreview ? preview : '', isRight ? right : ''].join(
        ' ',
      )}
    >
      <div
        className={[
          container,
          isXL ? xl : '',
          isSimple ? simple : '',
          settings?.bg_hidden ? hidden : '',
          isRight ? right : '',
          isPreview ? preview : '',
        ].join(' ')}
      >
        <div className={fog} style={{ '--minimap-opacity': fogOpacity } as CSSProperties} />

        <Buildings team={block.team} isXL={isXL} />
        <Creeps team={block.team} />
        <Heroes team={block.team} />
        <HeroUnits team={block.team} />
        <Couriers team={block.team} />
      </div>
    </div>
  )
}
const wrapper = 'wrapper-minimap'
const xl = 'xl'
const preview = 'preview'
const right = 'right'
const container = 'container-minimap'
const simple = 'simple'
const hidden = 'hidden'
const fog = 'fog'

export default Minimap
