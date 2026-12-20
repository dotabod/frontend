import type { MinimapUnitProps } from '@/lib/redux/store'

import { movingPosition } from './moving-position'

const Creep = ({ data, team }: MinimapUnitProps) => {
  const isEnemy = data.teamP !== team

  const position = {
    bottom: 0,
    left: 0,
    ...movingPosition(data.xposP, data.yposP),
  }

  return <div className={`container-creep ${isEnemy ? 'enemy' : ''}`} style={position} />
}

export default Creep
