import type { Cache, ScopedMutator } from 'swr'

// Saves live here, outside React, so they finish and roll back correctly after the control that
// started them is gone. A control may disappear because of its own optimistic value.

/** Any response a settings hook keeps in the SWR cache. Its shape belongs to that hook. */
interface CachedResponse {
  error?: unknown
}

interface Save {
  apply: (data: CachedResponse | undefined) => CachedResponse
  confirmed: boolean
  result: CachedResponse
  settled: Promise<void>
}

interface Ledger {
  /** What the server has confirmed. Only meaningful while something is pending. */
  base: CachedResponse | undefined
  pending: Save[]
  /** Null when nothing is pending, so everything in the cache is confirmed. */
  snapshot: { data: CachedResponse | undefined } | null
}

interface Lane {
  active: number
  waiting: (() => void)[]
}

interface Store {
  lanes: Map<string, Lane>
  ledgers: Map<string, Ledger>
  listeners: Set<() => void>
}

interface SaveOptions<TData extends object> {
  apply: (data: TData | undefined) => TData
  cache: Cache
  cachePath: string
  /** What the control shows when the cache is still empty, such as server-rendered data. */
  current: TData | undefined
  mutate: ScopedMutator
  revalidate: boolean
  /** Must reject when the change was not saved. */
  send: () => Promise<void>
  targetPath: string
}

const stores = new WeakMap<Cache, Store>()
const waitingLanes = new Set<Lane>()
let leaving = false

const storeFor = (cache: Cache): Store => {
  const store = stores.get(cache) ?? {
    lanes: new Map<string, Lane>(),
    ledgers: new Map<string, Ledger>(),
    listeners: new Set<() => void>(),
  }
  stores.set(cache, store)
  return store
}

// A page that is going away can't come back for the next request, so send them all now.
const sendWaiting = () => {
  leaving = true
  for (const lane of waitingLanes) {
    for (const start of lane.waiting.splice(0)) {
      lane.active += 1
      start()
    }
  }
  waitingLanes.clear()
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', sendWaiting)
  window.addEventListener('pageshow', () => {
    leaving = false
  })
}

const waitForTurn = async (lane: Lane) => {
  // oxlint-disable-next-line promise/avoid-new -- Safari before 17.4 has no Promise.withResolvers.
  await new Promise<void>((resolve) => {
    lane.waiting.push(resolve)
    waitingLanes.add(lane)
  })
}

// Two writes to one setting could reach the database in either order. Send them one at a time.
const sendInOrder = async (store: Store, path: string, send: () => Promise<void>) => {
  const lane = store.lanes.get(path) ?? { active: 0, waiting: [] }
  store.lanes.set(path, lane)
  if (lane.active > 0 && !leaving) {
    await waitForTurn(lane)
  } else {
    lane.active += 1
  }
  try {
    await send()
  } finally {
    const start = lane.waiting.shift()
    if (lane.waiting.length === 0) {
      waitingLanes.delete(lane)
    }
    if (start) {
      start()
    } else {
      lane.active -= 1
    }
  }
}

const notify = (store: Store, ledger: Ledger) => {
  ledger.snapshot = ledger.pending.length === 0 ? null : { data: ledger.base }
  for (const listener of store.listeners) {
    listener()
  }
}

const confirm = (ledger: Ledger, save: Save) => {
  save.confirmed = true
  while (ledger.pending[0]?.confirmed) {
    ledger.base = ledger.pending[0].result
    ledger.pending.shift()
  }
}

// Undo only this change. Later ones were built on top of it, so rebuild them without it.
const reject = (ledger: Ledger, save: Save) => {
  ledger.pending = ledger.pending.filter((entry) => entry !== save)
  let data = ledger.base
  for (const entry of ledger.pending) {
    entry.result = entry.apply(data)
    data = entry.result
  }
  // Rebuilding can leave a confirmed change at the front.
  const [first] = ledger.pending
  if (first?.confirmed) {
    confirm(ledger, first)
  }
  return data
}

/** Shows a change at once, sends it, and resolves to whether the server confirmed it. */
export const saveSettingChange = async <TData extends object>({
  apply,
  cache,
  cachePath,
  current,
  mutate,
  revalidate,
  send,
  targetPath,
}: SaveOptions<TData>): Promise<boolean> => {
  const store = storeFor(cache)
  const cached: { data?: CachedResponse } = cache.get(cachePath) ?? {}
  const start = cached.data ?? current
  const ledger: Ledger = store.ledgers.get(cachePath) ?? {
    base: start,
    pending: [],
    snapshot: null,
  }
  store.ledgers.set(cachePath, ledger)
  if (ledger.pending.length === 0) {
    ledger.base = start
  }

  const publish = async (data: CachedResponse | undefined) => {
    // SWR ignores reads that overlap a mutation, so keep one open until every save settles.
    const settling = ledger.pending.length > 0
    const settle = async () => {
      await Promise.all(
        ledger.pending.map(async ({ settled }) => {
          await settled
        }),
      )
      return data
    }
    await mutate<CachedResponse | undefined>(cachePath, settling ? settle() : data, {
      optimisticData: () => data,
      populateCache: !settling,
      revalidate: revalidate || ledger.base === undefined,
      rollbackOnError: false,
    })
  }

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SAFETY: each cache path holds one response type, and its hook supplies both the data and this function.
  const change = apply as Save['apply']
  const save: Save = {
    apply: change,
    confirmed: false,
    result: change(ledger.pending.at(-1)?.result ?? ledger.base),
    settled: Promise.resolve(),
  }
  ledger.pending.push(save)

  let saved = true
  const run = async () => {
    try {
      await sendInOrder(store, targetPath, send)
      confirm(ledger, save)
    } catch {
      saved = false
      void publish(reject(ledger, save))
    }
    notify(store, ledger)
  }
  save.settled = run()
  void publish(save.result)
  notify(store, ledger)
  await save.settled
  return saved
}

export const subscribeToSaves = (cache: Cache, listener: () => void) => {
  const { listeners } = storeFor(cache)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The confirmed data while a save is pending, or null when the cache is already confirmed. */
export const confirmedSnapshot = (cache: Cache, path?: string | null) =>
  storeFor(cache).ledgers.get(path ?? '')?.snapshot ?? null
