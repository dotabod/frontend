// A deploy replaces the page chunks, and a page still pointing at the old ones fails to import
// them (Sentry DOTABOD-FRONTEND-15E). OBS keeps overlays open across deploys, and pages that
// load within a minute or so of a deploy hit the same error on their own page chunk. A flaky
// network fails the same import for a chunk that still exists. Either way the page is broken
// until it is refreshed, so reload it to fetch the current HTML and chunks.
//
// A failed chunk can also leave the page without its providers, and then hooks such as
// useSubscription throw (Sentry DOTABOD-FRONTEND-16T).
//
// The first failure reloads at once. A failure soon after that reload used to leave the page
// broken for good, which an overlay nobody is looking at never recovers from. Now it waits
// before trying again, doubling the wait each time up to five minutes, so the page still heals
// without a reload loop. The count resets once a page goes ten minutes without a reload.
const ATTEMPTS_KEY = 'dotabod:chunk-reload-attempts'
const RELOAD_AT_KEY = 'dotabod:chunk-reload-at'
const FIRST_RETRY_DELAY_MS = 5000
const MAX_RETRY_DELAY_MS = 5 * 60_000
const RESET_AFTER_MS = 10 * 60_000

type Schedule = (reload: () => void, delayMs: number) => void

const scheduleWithTimeout: Schedule = (reload, delayMs) => {
  setTimeout(reload, delayMs)
}

const readNumber = function readNumber(storage: Pick<Storage, 'getItem'>, key: string): number {
  const value = Number(storage.getItem(key))
  return Number.isFinite(value) ? value : 0
}

export const chunkReloadDelay = function chunkReloadDelay(attempts: number): number {
  if (attempts <= 0) {
    return 0
  }
  return Math.min(FIRST_RETRY_DELAY_MS * 2 ** (attempts - 1), MAX_RETRY_DELAY_MS)
}

export const reloadAfterChunkError = function reloadAfterChunkError(
  location: Pick<Location, 'reload'>,
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  now: number,
  schedule: Schedule = scheduleWithTimeout,
): void {
  const lastReloadAt = readNumber(storage, RELOAD_AT_KEY)
  const attempts = now - lastReloadAt < RESET_AFTER_MS ? readNumber(storage, ATTEMPTS_KEY) : 0
  const delayMs = chunkReloadDelay(attempts)
  storage.setItem(ATTEMPTS_KEY, String(attempts + 1))
  storage.setItem(RELOAD_AT_KEY, String(now + delayMs))
  if (delayMs === 0) {
    location.reload()
    return
  }
  schedule(() => {
    location.reload()
  }, delayMs)
}

const CHUNK_ERROR_MESSAGES = [
  // Chromium
  'Failed to fetch dynamically imported module',
  // Firefox
  'error loading dynamically imported module',
  // Safari
  'Importing a module script failed',
]

export const isChunkLoadError = function isChunkLoadError(cause?: unknown): boolean {
  const message = cause instanceof Error ? cause.message : String(cause)
  return CHUNK_ERROR_MESSAGES.some((text) => message.includes(text))
}

const ATTEMPTS_BEFORE_REPORT = 3

// One reload normally fixes a missing chunk, so only a page that keeps failing is worth reporting.
export const isRecoveringFromChunkError = function isRecoveringFromChunkError(
  storage: () => Pick<Storage, 'getItem'>,
  now: number,
): boolean {
  try {
    const session = storage()
    const isRecent = now - readNumber(session, RELOAD_AT_KEY) < RESET_AFTER_MS
    return !isRecent || readNumber(session, ATTEMPTS_KEY) < ATTEMPTS_BEFORE_REPORT
  } catch {
    // Without session storage the page never reloads.
    return false
  }
}

// A page only ever starts one reload, however many chunk failures or missing providers it
// reports.
let reloadStarted = false

const startReload = function startReload(): void {
  if (reloadStarted || !('window' in globalThis)) {
    return
  }
  reloadStarted = true
  try {
    reloadAfterChunkError(window.location, window.sessionStorage, Date.now())
  } catch {
    // Without session storage there is no loop guard, so leave the page as it is.
  }
}

// A provider hook calls this when its provider is missing. Every layout
// has them, so that means a chunk failed to load in a way no listener below sees, and the page
// would stay crashed. Reloading fetches working chunks, with the same backoff.
export const reloadForMissingAppShell = function reloadForMissingAppShell(): void {
  startReload()
}

// For an overlay that crashed for any other reason. It reloads with the same backoff, so a crash
// that keeps happening settles at one reload every five minutes.
export const reloadBrokenOverlay = function reloadBrokenOverlay(): void {
  startReload()
}

const optionalFailures = new Set<unknown>()

// Imports something the page works without, so a failure must not reload the page. The caller
// still has to handle the rejection.
export const importOptional = async function importOptional<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load()
  } catch (error) {
    optionalFailures.add(error)
    throw error
  }
}

// The preload helper dispatches its event just before the import rejects, so wait for
// importOptional to see the same error before deciding.
const reloadUnlessOptional = function reloadUnlessOptional(event: Event): void {
  setTimeout(() => {
    if (!('payload' in event && optionalFailures.delete(event.payload))) {
      startReload()
    }
  }, 0)
}

// Vite's preload helper dispatches vite:preloadError when a page chunk or one of its
// dependencies fails to load. An import that bypasses the helper only shows up as an unhandled
// rejection, so that is watched too. Neither handler stops the error, so Sentry still sees it
// and reports it once reloading has not helped.
export const reloadOnChunkError = function reloadOnChunkError(): void {
  if (!('window' in globalThis)) {
    return
  }
  window.addEventListener('vite:preloadError', reloadUnlessOptional)
  window.addEventListener('unhandledrejection', (event) => {
    if (isChunkLoadError(event.reason)) {
      startReload()
    }
  })
}
