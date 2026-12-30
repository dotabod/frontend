'use client'

import { AutoCommandsCard } from '@/components/Dashboard/Features/auto-commands-card'
import ClippingCard from '@/components/Dashboard/Features/clipping-card'
import SceneSwitcher from '@/components/Dashboard/Features/scene-switcher'
import Header from '@/components/Dashboard/header'
import ErrorBoundary from '@/components/error-boundary'

const AdvancedPage = () => (
  <>
    <Header
      title='Advanced'
      subtitle='Configure match detection, OBS scene switching, and automatic commands.'
    />

    <div id='clipping'>
      <ErrorBoundary>
        <ClippingCard />
      </ErrorBoundary>
    </div>
    <div id='scene-switcher'>
      <ErrorBoundary>
        <SceneSwitcher />
      </ErrorBoundary>
    </div>
    <div id='auto-commands'>
      <ErrorBoundary>
        <AutoCommandsCard />
      </ErrorBoundary>
    </div>
  </>
)

export default AdvancedPage
