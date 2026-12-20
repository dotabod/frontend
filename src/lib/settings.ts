import type { ChatterSettingKeys } from '@/utils/subscription'

import type { SettingKeys } from './default-settings'
import { defaultSettings } from './default-settings'

interface Setting {
  key: string
  value: unknown
}

// SWR publishes a new list for each settings update. Reuse the index across
// readers of the same snapshot without retaining previous lists or profiles.
const indexes = new WeakMap<Setting[], Map<string, unknown>>()

const indexSettings = (settings: Setting[]) => {
  const cached = indexes.get(settings)
  if (cached) {
    return cached
  }
  const index = new Map<string, unknown>()
  for (const { key, value } of settings) {
    if (!index.has(key)) {
      index.set(key, value)
    }
  }
  indexes.set(settings, index)
  return index
}

const isSettingKey = (key: string): key is SettingKeys => Object.hasOwn(defaultSettings, key)

const chatterDefaults = new Map<string, boolean>(
  Object.entries(defaultSettings.chatters).map(([key, entry]) => [key, entry.enabled]),
)

const readChatter = (index: Map<string, unknown> | undefined, key: string) => {
  const chatters = index?.get('chatters')
  if (chatters instanceof Object) {
    const entry: unknown = Object.getOwnPropertyDescriptor(chatters, key)?.value
    if (
      entry instanceof Object &&
      'enabled' in entry &&
      (entry.enabled === true || entry.enabled === false)
    ) {
      return entry.enabled
    }
  }
  return chatterDefaults.get(key)
}

export const getValueOrDefault = function getValueOrDefault(
  key: SettingKeys | ChatterSettingKeys | undefined,
  settings?: Setting[],
) {
  if (key === undefined) {
    return key
  }
  const index = settings && indexSettings(settings)
  if (isSettingKey(key)) {
    return index?.get(key) ?? defaultSettings[key]
  }
  return readChatter(index, key.slice('chatters.'.length))
}
