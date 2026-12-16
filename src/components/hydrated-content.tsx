import { useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'

const subscribe = () => () => {
  // Hydration snapshots do not need an external event subscription.
}
const getClientSnapshot = () => true
const getServerSnapshot = () => false

export const HydratedContent = ({
  children,
  clientOnly = false,
}: {
  children: ReactNode
  clientOnly?: boolean
}) => {
  const mounted = useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot)
  if (clientOnly && !mounted) {
    return null
  }
  return (
    <div style={{ display: 'contents', visibility: mounted ? undefined : 'hidden' }}>
      {children}
    </div>
  )
}
