import { useMotionValue, useMotionValueEvent, useSpring } from 'framer-motion'
import { useEffect, useRef } from 'react'

interface AnimatedNumberProps {
  from: number
  to: number
}

export const AnimatedNumber = ({ from, to }: AnimatedNumberProps) => {
  const ref = useRef<HTMLSpanElement>(null)
  const motionValue = useMotionValue(from)
  const springValue = useSpring(motionValue)

  useEffect(() => {
    motionValue.set(to)
  }, [motionValue, to])

  useMotionValueEvent(springValue, 'change', (latest) => {
    const element = ref.current
    const value = String(Math.round(latest))
    if (element && element.textContent !== value) {
      element.textContent = value
    }
  })

  return <span ref={ref}>{from}</span>
}
