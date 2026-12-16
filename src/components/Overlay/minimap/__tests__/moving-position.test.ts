import { describe, expect, it } from 'vitest'

import { movingPosition } from '../moving-position'

describe(movingPosition, () => {
  it('moves up from the bottom of the map without rotating the translation', () => {
    expect(movingPosition(0, 32.5)).toStrictEqual({ transform: 'translate(0px, -32.5px)' })
    expect(movingPosition(10, 20, -90)).toStrictEqual({
      transform: 'translate(10px, -20px) rotate(-90deg)',
    })
  })

  it('uses the map dimensions for the backend percentage feed', () => {
    expect(movingPosition('15.300%', '25.004%', -80, true)).toStrictEqual({
      transform: 'translate(15.3cqw, -25.004cqh) rotate(-80deg)',
    })
    expect(movingPosition('-1.100%', '-0.500%', undefined, true)).toStrictEqual({
      transform: 'translate(-1.1cqw, 0.5cqh)',
    })
  })

  it('keeps percentage offsets for older OBS versions', () => {
    expect(movingPosition('15%', '25%', 0, false)).toStrictEqual({
      bottom: '25%',
      left: '15%',
      transform: 'rotate(0deg)',
    })
  })

  it('still places a unit with no heading', () => {
    expect(movingPosition(12, 0, Number.NaN).transform).toBe('translate(12px, 0px) rotate(45deg)')
  })
})
