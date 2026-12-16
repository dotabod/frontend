import { createContext, useContext } from 'react'

import type { defaultSettings, SettingKeys } from '@/lib/default-settings'
import { getValueOrDefault } from '@/lib/settings'

type BooleanSetting = {
  [Key in SettingKeys]: (typeof defaultSettings)[Key] extends boolean ? Key : never
}[SettingKeys]

export type SettingsList = Parameters<typeof getValueOrDefault>[1]
export const SettingsListContext = createContext<SettingsList>(undefined)

// The subscription provider already subscribes to the settings response. Readers
// need neither an additional SWR subscription nor mutation and abort state.
export const useSettingEnabled = (key: BooleanSetting) =>
  Boolean(getValueOrDefault(key, useContext(SettingsListContext)))
