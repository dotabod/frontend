import type { SteamAccount, SubscriptionTier } from '@prisma/client'
import { addBreadcrumb, captureException } from '@sentry/nextjs'
import { App } from 'antd'
import { useRouter } from 'next/router'
import { useState, useSyncExternalStore } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { z } from 'zod'

import { useSubscription } from '@/hooks/use-subscription'
import { Settings } from '@/lib/default-settings'
import type { SettingKeys } from '@/lib/default-settings'
import { canAccessFeature, SUBSCRIPTION_TIERS } from '@/utils/subscription'
import type { ChatterSettingKeys } from '@/utils/subscription'

import { fetcher } from '../fetcher'
import { getValueOrDefault } from '../settings'
import { confirmedSnapshot, saveSettingChange, subscribeToSaves } from '../settings-saves'
import { settingsPath, SETTINGS_SWR_OPTIONS } from '../settings-swr'

const describeMutationFailure = function describeMutationFailure(status?: number): string {
  if (status === 403) {
    return "You don't have permission to change this setting."
  }
  if (status === 401) {
    return "Couldn't save. Sign in again."
  }
  if (status === 400 || status === 422) {
    return "That setting can't be set to this value."
  }
  if (status === 429) {
    return "You're changing settings too quickly. Try again in a moment."
  }
  if (status === undefined) {
    return "Couldn't reach the server. Check your connection."
  }
  return "Couldn't save. Try again in a moment."
}

const scalar = z.union([z.string(), z.number()])
const describeChange = ({ change }: { change: object | string }) => {
  const value = change instanceof Object && 'enabled' in change ? change.enabled : change
  if (value === true) {
    return 'enabled'
  }
  if (value === false) {
    return 'disabled'
  }
  return scalar.safeParse(value).data ?? 'updated'
}

interface UpdateProps {
  path?: string | null
  revalidate?: boolean
}

interface SettingEntry {
  key: string
  value: unknown
}

interface SettingsData {
  settings?: SettingEntry[]
  locale?: string | null
  mmr?: number | null
  Account?: {
    providerAccountId?: string
  }
  SteamAccount?: {
    steam32Id: number
    mmr: number
    leaderboard_rank: number | null
  }[]
  stream_online?: boolean
  beta_tester?: boolean
  error?: unknown
}

interface MutationValue {
  value: unknown
}

export type SettingsSteamAccount = Pick<
  SteamAccount,
  'steam32Id' | 'mmr' | 'name' | 'leaderboard_rank'
> & {
  canEdit: boolean
  connectedUserIds?: string[]
}

type AccountMutationValue = SettingsSteamAccount & {
  delete?: boolean
}

export { SETTINGS_SWR_OPTIONS } from '../settings-swr'

interface PatchOptions {
  targetPath: string
  change: object | string
  message: ReturnType<typeof App.useApp>['message']
}

// Browsers refuse a request that must outlive the page if its body is over 64 KB.
const MAX_KEEPALIVE_LENGTH = 60_000

const patchSetting = async function patchSetting({
  targetPath,
  change,
  message,
}: PatchOptions): Promise<void> {
  let response: Response | undefined
  try {
    const body = JSON.stringify(change)
    // Never abort this request. The user already sees the change as made.
    response = await fetch(targetPath, {
      body,
      keepalive: body.length < MAX_KEEPALIVE_LENGTH,
      method: 'PATCH',
    })
    if (!response.ok) {
      throw new Error(`Settings PATCH ${response.status}`)
    }
    message.open({
      content: `Success! Setting is now ${describeChange({ change })}`,
      type: 'success',
    })
  } catch (error) {
    if (
      response === undefined &&
      error instanceof TypeError &&
      /^(?:Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.?)$/u.test(
        error.message,
      )
    ) {
      addBreadcrumb({
        category: 'settings-mutation',
        data: { path: targetPath },
        level: 'warning',
        message: 'Network unavailable while saving settings',
      })
    } else {
      captureException(error, {
        extra: { path: targetPath, status: response?.status },
        tags: { feature: 'settings-mutation' },
      })
    }
    message.open({
      content: describeMutationFailure(response?.status),
      type: 'error',
    })
    throw error
  }
}

export const useUpdate = <TData extends object, TNewValue extends object | string = TData>({
  path,
  revalidate = false,
  dataTransform,
}: UpdateProps & {
  dataTransform?: (data: TData | undefined, newValue: TNewValue) => TData
}) => {
  const router = useRouter()
  const { data, error } = useSWR<TData, Error & { status?: number }>(
    router.isReady ? path : null,
    fetcher,
    {
      ...SETTINGS_SWR_OPTIONS,
      shouldRetryOnError(err) {
        return err.status !== 404 && err.status !== 403
      },
    },
  )
  const { cache, mutate } = useSWRConfig()
  const { message } = App.useApp()

  const [savesInFlight, setSavesInFlight] = useState(0)
  const confirmed = useSyncExternalStore(
    (listener) => subscribeToSaves(cache, listener),
    () => confirmedSnapshot(cache, path),
    () => null,
  )

  // Update loading logic to consider both data and error
  // This ensures loading becomes false when we get an error response
  const loading = data === undefined && !error

  const applyChange = (current: TData | undefined, change: TNewValue): TData =>
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SAFETY: without a transform, the new value is the whole cached response.
    dataTransform ? dataTransform(current, change) : (change as TData & TNewValue)

  const saveSetting = async (newValue: TNewValue, customPath = '') => {
    const targetPath = customPath || path
    if (targetPath === null || targetPath === undefined || targetPath === '') {
      return false
    }
    const endpoint: string = targetPath
    const cachePath = path ?? endpoint

    // The save outlives this component. A control can disappear because of its own change, and
    // the user can leave straight after making it.
    setSavesInFlight((count) => count + 1)
    const saved = await saveSettingChange<TData>({
      apply: (current) => applyChange(current, newValue),
      cache,
      cachePath,
      current: data,
      mutate,
      revalidate,
      send: async () => {
        await patchSetting({ change: newValue, message, targetPath: endpoint })
      },
      targetPath: endpoint,
    })
    setSavesInFlight((count) => count - 1)
    return saved
  }

  const updateSetting = (newValue: TNewValue, customPath?: string) => {
    void saveSetting(newValue, customPath)
  }

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SAFETY: this path only ever caches TData.
  const confirmedData = confirmed === null ? data : (confirmed.data as TData | undefined)

  return {
    /** The last data the server confirmed. `data` also includes changes still being saved. */
    confirmedData,
    data,
    error,
    isSaving: savesInFlight > 0,
    loading,
    mutate,
    saveSetting,
    updateSetting,
  }
}

export const useUpdateAccount = function useUpdateAccount() {
  const { confirmedData, data, loading, isSaving, updateSetting } = useUpdate<
    { accounts?: SettingsSteamAccount[] },
    AccountMutationValue[]
  >({
    dataTransform: (existing, newValue) => {
      const updatesById = new Map<number, AccountMutationValue>(
        newValue.map((account) => [account.steam32Id, account]),
      )
      const existingAccounts = existing?.accounts ?? []
      const existingAccountIds = new Set(existingAccounts.map(({ steam32Id }) => steam32Id))

      return {
        accounts: [
          ...existingAccounts.flatMap((account) => {
            if (!account.canEdit) {
              return [account]
            }

            const update = updatesById.get(account.steam32Id)
            if (!update) {
              return [account]
            }
            if (update.delete === true) {
              return []
            }
            return [{ ...account, ...update }]
          }),
          ...newValue.filter(
            (account) => account.delete !== true && !existingAccountIds.has(account.steam32Id),
          ),
        ],
      }
    },
    path: '/api/settings/accounts',
  })

  return { confirmedData, data, isSaving, loading, update: updateSetting }
}

export const useUpdateLocale = (props?: UpdateProps) => {
  const { data, loading, isSaving, updateSetting } = useUpdate<{ locale?: string }, string>({
    dataTransform: (_previous, locale) => ({ locale }),
    path: '/api/settings/locale',
    ...props,
  })

  return { data, isSaving, loading, update: updateSetting }
}

interface UpdateSettingResult<T = boolean> {
  /** The last value the server confirmed. `data` also shows a change still being saved. */
  confirmed: T
  data: T
  original: SettingsData
  error: unknown
  loading: boolean
  isSaving: boolean
  updateSetting: (newValue: T) => void
  mutate: () => void
  tierAccess: {
    hasAccess: boolean
    requiredTier: SubscriptionTier
  }
}

const withSetting = (
  current: SettingsData,
  key: SettingKeys | ChatterSettingKeys | undefined,
  { value }: MutationValue,
): SettingsData => {
  if (key === undefined) {
    return current
  }
  if (key === Settings.mmr) {
    return { ...current, mmr: z.number().parse(value) }
  }
  const chatter = key.startsWith('chatters.')
  const settingKey = chatter ? Settings.chatters : key
  const settings = [...(current.settings ?? [])]
  const index = settings.findIndex((entry) => entry.key === settingKey)
  const previous = settings[index]?.value
  let nextValue = value
  if (chatter && previous instanceof Object && value instanceof Object) {
    nextValue = Object.fromEntries([...Object.entries(previous), ...Object.entries(value)])
  }

  if (index === -1) {
    settings.push({ key: settingKey, value: nextValue })
  } else {
    settings[index] = { ...settings[index], value: nextValue }
  }
  return { ...current, settings }
}

export function useUpdateSetting<T = boolean>(
  key?: SettingKeys | ChatterSettingKeys,
): UpdateSettingResult<T>
export function useUpdateSetting(key?: SettingKeys | ChatterSettingKeys) {
  const router = useRouter()
  const { subscription } = useSubscription()

  const url = settingsPath(router.isReady, router.pathname, router.query.userId)

  const {
    confirmedData,
    data,
    mutate,
    loading,
    isSaving,
    error,
    updateSetting: update,
  } = useUpdate<SettingsData, MutationValue>({
    dataTransform: (current, change) => withSetting(current ?? {}, key, change),
    path: url,
  })

  const readValue = (from?: SettingsData) =>
    key === Settings.mmr ? (from?.mmr ?? 0) : getValueOrDefault(key, from?.settings)
  // Chatter keys (`chatters.x`) are resolved by getValueOrDefault above, which falls back to
  // the real per-chatter default (on/off). Don't re-derive here with `?? false` — that showed
  // default-on chatters as off in dotted-key consumers (e.g. the What's New card).

  const tierAccess =
    key === undefined
      ? { hasAccess: false, requiredTier: SUBSCRIPTION_TIERS.PRO }
      : canAccessFeature(key, subscription)

  const updateSetting = (newValue: MutationValue['value']) => {
    if (key === undefined || !tierAccess.hasAccess || url === null) {
      return
    }

    if (key?.startsWith('chatters.')) {
      const [, chatterKey] = key.split('.')
      update(
        { value: { [chatterKey]: { enabled: newValue } } },
        `/api/settings/${Settings.chatters}`,
      )
      return
    }

    update({ value: newValue }, `/api/settings/${key}`)
  }

  return {
    confirmed: readValue(confirmedData),
    data: readValue(data),
    error,
    isSaving,
    loading,
    mutate: () => {
      if (url !== null) {
        void mutate(url)
      }
    },
    original: data ?? {},
    tierAccess,
    updateSetting,
  }
}
