import { useSyncExternalStore } from 'react'

const LOAD_TIMEOUT_MS = 10_000
const POLL_MS = 100

// Opening the chat is a request for the service, so it may load without cookie consent.
let requested = false
const listeners = new Set<() => void>()

const subscribe = (notify: () => void) => {
  listeners.add(notify)
  return () => {
    listeners.delete(notify)
  }
}

export const useChatRequested = () =>
  useSyncExternalStore(
    subscribe,
    () => requested,
    () => false,
  )

const setRequested = (value: boolean) => {
  requested = value
  for (const notify of listeners) {
    notify()
  }
}

/** Turning support chat off also ends a chat that was opened on request. */
export const forgetChatRequest = () => {
  setRequested(false)
}

const loadedWidget = () => {
  const widget = window.HubSpotConversations?.widget
  return widget?.status().loaded === true ? widget : null
}

const waitForWidget = async () =>
  // oxlint-disable-next-line promise/avoid-new -- Safari before 17.4 has no Promise.withResolvers.
  await new Promise<HubSpotConversationsWidget | null>((resolve) => {
    const deadline = Date.now() + LOAD_TIMEOUT_MS
    const check = () => {
      const widget = loadedWidget()
      if (widget !== null || Date.now() >= deadline) {
        resolve(widget)
        return
      }
      window.setTimeout(check, POLL_MS)
    }
    check()
  })

/** Loads the chat if needed and opens it. Resolves to false when the browser blocks it. */
export const openSupportChat = async (): Promise<boolean> => {
  // The widget never loads over HTTP, so don't make local development wait for it.
  if (window.location.protocol !== 'https:') {
    return false
  }
  setRequested(true)
  const widget = await waitForWidget()
  widget?.open()
  return widget !== null
}
