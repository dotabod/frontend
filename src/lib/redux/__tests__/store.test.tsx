import { act, cleanup, renderHook } from '@testing-library/react'
import type { PropsWithChildren } from 'react'
import { Provider, useSelector } from 'react-redux'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import store, {
  selectBuildings,
  selectCouriers,
  selectCreeps,
  selectHasBrewlings,
  selectHeroes,
  selectHeroUnits,
  setMinimapDataBuildings,
  setMinimapDataCouriers,
  setMinimapDataCreeps,
  setMinimapDataHeroes,
  setMinimapDataHeroUnits,
  setMinimapStatus,
} from '../store'

const wrapper = ({ children }: PropsWithChildren) => <Provider store={store}>{children}</Provider>

const unit = (unitname: string) => ({
  image: unitname,
  name: unitname,
  teamP: 'radiant',
  unitname,
  xposP: 10,
  yaw: 0,
  yposP: 20,
})

describe('minimap collection subscriptions', () => {
  beforeEach(() => {
    store.dispatch(setMinimapDataBuildings(null))
    store.dispatch(setMinimapDataCouriers(null))
    store.dispatch(setMinimapDataCreeps(null))
    store.dispatch(setMinimapDataHeroes(null))
    store.dispatch(setMinimapDataHeroUnits(null))
    store.dispatch(setMinimapStatus(null))
  })

  afterEach(cleanup)

  it('hides Brewmaster only while at least three brewlings are present', () => {
    const brewling = unit('npc_dota_brewmaster_fire_1')
    const pair = [brewling, brewling, unit('warlock_golem')]
    store.dispatch(setMinimapDataHeroUnits(pair))
    expect(selectHasBrewlings(store.getState())).toBeFalsy()
    store.dispatch(setMinimapDataHeroUnits([...pair, brewling]))
    expect(selectHasBrewlings(store.getState())).toBeTruthy()
    store.dispatch(setMinimapDataHeroUnits(null))
    expect(selectHasBrewlings(store.getState())).toBeFalsy()
  })

  it('ignores unrelated updates while collections are absent, then renders arriving entities', () => {
    let renders = 0
    const { result } = renderHook(
      () => {
        renders += 1
        return {
          buildings: useSelector(selectBuildings),
          couriers: useSelector(selectCouriers),
          creeps: useSelector(selectCreeps),
          heroUnits: useSelector(selectHeroUnits),
          heroes: useSelector(selectHeroes),
        }
      },
      { wrapper },
    )
    const initialRenders = renders

    act(() => {
      store.dispatch(setMinimapStatus({ active: true, hero: 'npc_dota_hero_axe' }))
    })

    expect(renders).toBe(initialRenders)
    expect(Object.values(result.current)).toStrictEqual([[], [], [], [], []])

    const hero = {
      image: 'hero',
      name: 'axe',
      teamP: 'radiant',
      unitname: 'npc_dota_hero_axe',
      xposP: 10,
      yaw: 0,
      yposP: 20,
    }
    act(() => {
      store.dispatch(setMinimapDataHeroes([hero]))
    })

    expect(renders).toBe(initialRenders + 1)
    expect(result.current.heroes).toStrictEqual([hero])
  })
})
