export const SETTINGS_SWR_OPTIONS = {
  dedupingInterval: 60_000,
  errorRetryCount: 1,
  errorRetryInterval: 30_000,
  focusThrottleInterval: 120_000,
  revalidateIfStale: false,
  revalidateOnFocus: false,
  revalidateOnReconnect: false,
} as const

export const settingsPath = (isReady: boolean, pathname: string, queryId?: string | string[]) => {
  if (!isReady) {
    return null
  }
  const userId = Array.isArray(queryId) ? queryId[0] : queryId
  if (userId !== undefined && userId !== '') {
    return `/api/settings?id=${encodeURIComponent(userId)}`
  }
  return pathname.startsWith('/dashboard') || pathname.startsWith('/overlay')
    ? '/api/settings'
    : null
}
