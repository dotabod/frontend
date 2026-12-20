'use client'

import { clsx } from 'clsx'
import { useInView, useMotionValue, useMotionValueEvent, useSpring } from 'framer-motion'
import type { EffectCallback } from 'react'
import { useEffect, useRef } from 'react'

const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const spring = { damping: 60, stiffness: 100 }

const NumberTicker = ({
  value,
  direction = 'up',
  delay = 0,
  className,
}: {
  value: number
  direction?: 'up' | 'down'
  className?: string
  delay?: number
}) => {
  const ref = useRef<HTMLSpanElement>(null)
  const start = direction === 'down' ? value : 0
  const end = direction === 'down' ? 0 : value
  const motionValue = useMotionValue(start)
  const springValue = useSpring(motionValue, spring)
  const isInView = useInView(ref, { once: true })

  useEffect((): ReturnType<EffectCallback> => {
    if (!isInView) {
      return
    }
    const timer = setTimeout(() => {
      motionValue.set(end)
    }, delay * 1000)
    return () => {
      clearTimeout(timer)
    }
  }, [motionValue, isInView, delay, end])

  const previous = useRef(start)
  useMotionValueEvent(springValue, 'change', (latest) => {
    const rounded = Math.round(latest)
    if (ref.current && rounded !== previous.current) {
      previous.current = rounded
      ref.current.textContent = integer.format(rounded)
    }
  })

  return (
    <span className={clsx('inline-block tracking-wider tabular-nums', className)} ref={ref}>
      {integer.format(start)}
    </span>
  )
}

export default NumberTicker
