import type { ReactNode } from 'react'

import { AppProviders } from '@/components/app-providers'

const ProvidersLayout = ({ children }: { children: ReactNode }) => (
  <AppProviders>{children}</AppProviders>
)

export default ProvidersLayout
