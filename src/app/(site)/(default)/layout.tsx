import type { ReactNode } from 'react'

import HomepageShell from '@/components/Homepage/homepage-shell'

const SiteLayout = ({ children }: { children: ReactNode }) => (
  <HomepageShell>{children}</HomepageShell>
)

export default SiteLayout
