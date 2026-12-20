import { useSyncExternalStore } from 'react'

const defaultSize = { height: 1080, width: 1920 }
let currentSize = defaultSize
let frame: number | null = null
const listeners = new Set<() => void>()

const update = () => {
  frame = null
  const { innerWidth: width, innerHeight: height } = window
  // A hidden OBS browser source can report a zero-sized viewport.
  if (width <= 0 || height <= 0 || (width === currentSize.width && height === currentSize.height)) {
    return
  }
  currentSize = { height, width }
  for (const notify of listeners) {
    notify()
  }
}

const scheduleUpdate = () => {
  frame ??= window.requestAnimationFrame(update)
}

const subscribe = (notify: () => void) => {
  listeners.add(notify)
  if (listeners.size === 1) {
    window.addEventListener('resize', scheduleUpdate)
    update()
  }
  return () => {
    listeners.delete(notify)
    if (listeners.size === 0) {
      window.removeEventListener('resize', scheduleUpdate)
      if (frame !== null) {
        window.cancelAnimationFrame(frame)
        frame = null
      }
    }
  }
}

const getSnapshot = () => currentSize
const getServerSnapshot = () => defaultSize

export const useWindowSize = () => useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
