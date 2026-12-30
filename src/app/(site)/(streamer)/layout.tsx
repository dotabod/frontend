import type { ReactNode } from 'react'

import HomepageShell from '@/components/Homepage/homepage-shell'

const StreamerLayout = ({ children }: { children: ReactNode }) => (
  <HomepageShell streamerPage>{children}</HomepageShell>
)

export default StreamerLayout
