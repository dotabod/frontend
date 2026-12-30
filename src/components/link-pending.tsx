'use client'

import { clsx } from 'clsx'
import { useLinkStatus } from 'next/link'

/**
 * A bar that pulses inside a <Link> while its page is still on the way. It waits a moment first, so
 * a quick navigation shows nothing. Place it with `className`; it takes no space.
 */
export const LinkPending = ({ className }: { className: string }) => {
  const { pending } = useLinkStatus()
  if (!pending) {
    return null
  }
  return (
    <span
      aria-hidden
      data-link-pending
      className={clsx(
        'animate-link-pending motion-reduce:animate-link-pending-still pointer-events-none absolute h-0.5 rounded-full bg-purple-400 opacity-0',
        className,
      )}
    />
  )
}
