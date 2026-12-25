import { useSyncExternalStore } from 'react'

const subscribe = () => () => {
  // Hydration snapshots do not need an external event subscription.
}
const getClientSnapshot = () => true
const getServerSnapshot = () => false

/** False on the server and during hydration, true from the first client render after it. */
export const useHydrated = () =>
  useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot)
