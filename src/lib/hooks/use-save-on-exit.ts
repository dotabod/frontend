import { useEffect, useEffectEvent } from 'react'

/**
 * Runs `save` when the control unmounts or the page is hidden or closed. Use it for an edit that
 * is waiting for something else, such as a blur, before it is sent.
 */
export const useSaveOnExit = (save: () => void) => {
  const flush = useEffectEvent(save)

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') {
        flush()
      }
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      flush()
    }
  }, [])
}
