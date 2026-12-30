export const SETTINGS_SWR_OPTIONS = {
  dedupingInterval: 60_000,
  errorRetryCount: 1,
  errorRetryInterval: 30_000,
  focusThrottleInterval: 120_000,
  revalidateIfStale: false,
  revalidateOnFocus: false,
  revalidateOnReconnect: false,
} as const

export const settingsPath = (pathname: string, paramId?: string | string[]) => {
  const userId = Array.isArray(paramId) ? paramId[0] : paramId
  if (userId !== undefined && userId !== '') {
    return `/api/settings?id=${encodeURIComponent(userId)}`
  }
  // A streamer's profile can be /overlayfan or /dashboard_guy, so match the whole segment.
  return /^\/(?:dashboard|overlay)(?:\/|$)/u.test(pathname) ? '/api/settings' : null
}
