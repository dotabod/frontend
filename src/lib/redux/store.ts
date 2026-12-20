import { configureStore, createSelector, createSlice } from '@reduxjs/toolkit'
import type { PayloadAction } from '@reduxjs/toolkit'

import type { blockType } from '@/lib/dev-consts'

interface MinimapEntity {
  id?: number
  teamP: string
  image: string
  unitname: string
  name: string
  yaw: number
  xposP: string | number
  yposP: string | number
}

export interface MinimapUnitProps {
  data: MinimapEntity
  team: blockType['team']
}

type MinimapLayer = MinimapEntity[] | null

interface AppState {
  buildings: MinimapLayer
  couriers: MinimapLayer
  creeps: MinimapLayer
  hero_units: MinimapLayer
  heroes: MinimapLayer
  isPreview: boolean
  isTest: boolean
  settings: { bg_hidden?: boolean; hero_display?: 'custom' | 'default' | 'icon' } | null
  status: { active?: boolean; hero: string } | null
}

const initialState: AppState = {
  buildings: null,
  couriers: null,
  creeps: null,
  hero_units: null,
  heroes: null,
  isPreview: false,
  isTest: false,
  settings: null,
  status: null,
}

const appSlice = createSlice({
  initialState,
  name: 'app',
  reducers: {
    setMinimapDataBuildings: (state, action: PayloadAction<MinimapLayer>) => {
      state.buildings = action.payload
    },
    setMinimapDataCouriers: (state, action: PayloadAction<MinimapLayer>) => {
      state.couriers = action.payload
    },
    setMinimapDataCreeps: (state, action: PayloadAction<MinimapLayer>) => {
      state.creeps = action.payload
    },
    setMinimapDataHeroUnits: (state, action: PayloadAction<MinimapLayer>) => {
      state.hero_units = action.payload
    },
    setMinimapDataHeroes: (state, action: PayloadAction<MinimapLayer>) => {
      state.heroes = action.payload
    },
    setMinimapSettings: (state, action: PayloadAction<AppState['settings']>) => {
      state.settings = action.payload
    },
    setMinimapStatus: (state, action: PayloadAction<AppState['status']>) => {
      state.status = action.payload
    },
    setPreview: (state, action: PayloadAction<boolean>) => {
      state.isPreview = action.payload
    },
    setTest: (state, action: PayloadAction<boolean>) => {
      state.isTest = action.payload
    },
  },
})

// Create the store
const store = configureStore({
  reducer: appSlice.reducer,
})

// Export actions separately for easy access
export const {
  setMinimapStatus,

  setMinimapDataHeroes,
  setMinimapDataHeroUnits,
  setMinimapDataBuildings,
  setMinimapDataCreeps,
  setMinimapDataCouriers,
} = appSlice.actions

export const selectIsPreview = (state: AppState) => state.isPreview

export const selectStatus = (state: AppState) => state.status

export const selectSettings = (state: AppState) => state.settings

export const selectMainHero = (state: AppState) =>
  state.status ? state.status.hero.replace('npc_dota_hero_', '') : ''

const emptyEntities: readonly MinimapEntity[] = Object.freeze([])

export const selectHeroes = (state: AppState) => state.heroes ?? emptyEntities

export const selectHeroUnits = (state: AppState) => state.hero_units ?? emptyEntities

export const selectHasBrewlings = createSelector([selectHeroUnits], (units) => {
  let count = 0
  for (const unit of units) {
    if (unit.unitname.includes('brewmaster')) {
      count += 1
      if (count >= 3) {
        return true
      }
    }
  }
  return false
})

export const selectBuildings = (state: AppState) => state.buildings ?? emptyEntities

export const selectCreeps = (state: AppState) => state.creeps ?? emptyEntities

export const selectCouriers = (state: AppState) => state.couriers ?? emptyEntities

export default store
