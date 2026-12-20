import { createContext, useContext } from 'react'

import { defaultSettings } from '@/lib/default-settings'
import type { SettingKeys } from '@/lib/default-settings'
import { getValueOrDefault } from '@/lib/settings'

type KeysOfType<Value> = {
  [Key in SettingKeys]: (typeof defaultSettings)[Key] extends Value ? Key : never
}[SettingKeys]

export type SettingsList = Parameters<typeof getValueOrDefault>[1]
export const SettingsListContext = createContext<SettingsList>(undefined)

// The subscription provider already subscribes to the settings response. Readers
// need neither an additional SWR subscription nor mutation and abort state.
export const useSettingEnabled = (key: KeysOfType<boolean>) =>
  Boolean(getValueOrDefault(key, useContext(SettingsListContext)))

type ScalarKey = KeysOfType<number | string>

const matchesDefault = <Key extends ScalarKey>(
  key: Key,
  value: unknown,
): value is (typeof defaultSettings)[Key] => typeof value === typeof defaultSettings[key]

export const useSettingValue = <Key extends ScalarKey>(key: Key) => {
  const value = getValueOrDefault(key, useContext(SettingsListContext))
  return matchesDefault(key, value) ? value : defaultSettings[key]
}
