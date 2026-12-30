import type { ReactNode } from 'react'

import { OverlayProviders } from '@/components/app-providers'

const OverlayLayout = ({ children }: { children: ReactNode }) => (
  <OverlayProviders>{children}</OverlayProviders>
)

export default OverlayLayout
