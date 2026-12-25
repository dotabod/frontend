import type { ReactNode } from 'react'

import { useHydrated } from '@/lib/hooks/use-hydrated'

export const HydratedContent = ({
  children,
  clientOnly = false,
}: {
  children: ReactNode
  clientOnly?: boolean
}) => {
  const mounted = useHydrated()
  if (clientOnly && !mounted) {
    return null
  }
  return (
    <div style={{ display: 'contents', visibility: mounted ? undefined : 'hidden' }}>
      {children}
    </div>
  )
}
