import { useSyncExternalStore } from 'react'

// The origin is fixed for the lifetime of the document. Only the suffix changes.
const subscribe = () => () => {
  // No events to subscribe to.
}
const readOrigin = () => window.location.origin
const serverOrigin = () => ''

export const useBaseUrl = (append?: string) => {
  const origin = useSyncExternalStore(subscribe, readOrigin, serverOrigin)
  return origin !== '' && append !== undefined && append !== '' ? `${origin}/${append}` : origin
}
