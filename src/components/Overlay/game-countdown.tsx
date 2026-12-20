import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { EffectCallback, ReactNode } from 'react'

interface GameCountdownProps {
  duration: number
  paused: boolean
  onComplete: () => void
  children: (remaining: number) => ReactNode
}

// A game timer only needs a wakeup when the displayed second changes. Re-read
// the deadline after a late tick and preserve fractions of a second on pause.
export const GameCountdown = ({ children, duration, onComplete, paused }: GameCountdownProps) => {
  const [remaining, setRemaining] = useState(() => Math.ceil(duration))
  const remainingMs = useRef(duration * 1000)
  const finish = useEffectEvent(onComplete)

  useEffect((): ReturnType<EffectCallback> => {
    if (paused || remainingMs.current <= 0) {
      return
    }
    const deadline = performance.now() + remainingMs.current
    let timer: number
    const tick = () => {
      const ms = Math.max(0, deadline - performance.now())
      setRemaining(Math.ceil(ms / 1000))
      if (ms === 0) {
        finish()
      } else {
        timer = window.setTimeout(tick, Math.ceil(ms % 1000 || 1000))
      }
    }
    timer = window.setTimeout(tick, Math.ceil(remainingMs.current % 1000 || 1000))
    return () => {
      window.clearTimeout(timer)
      remainingMs.current = Math.max(0, deadline - performance.now())
    }
  }, [paused])

  return (
    <div className='relative flex items-center justify-center' style={{ height: 55, width: 55 }}>
      {children(remaining)}
    </div>
  )
}
