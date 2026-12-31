import type { ReactNode } from 'react'

import { useHydrated } from '@/lib/hooks/use-hydrated'

export const HydratedContent = ({
  children,
  clientOnly = false,
  showsFirst = false,
}: {
  children: ReactNode
  clientOnly?: boolean
  /** Show the server HTML without waiting for React to take over. */
  showsFirst?: boolean
}) => {
  const mounted = useHydrated()
  if (clientOnly && !mounted) {
    return null
  }
  return (
    <div style={{ display: 'contents', visibility: mounted || showsFirst ? undefined : 'hidden' }}>
      {children}
    </div>
  )
}
