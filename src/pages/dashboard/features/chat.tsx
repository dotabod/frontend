import Head from 'next/head'
import type { ReactElement } from 'react'

import DashboardShell from '@/components/Dashboard/dashboard-shell'
import ChatterCard from '@/components/Dashboard/Features/chatter-card'
import NewFeatureChatToggles from '@/components/Dashboard/Features/new-feature-chat-toggles'
import Header from '@/components/Dashboard/header'
import ErrorBoundary from '@/components/error-boundary'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'
import type { NextPageWithLayout } from '@/pages/_app'

const FeaturesPage: NextPageWithLayout = () => (
  <>
    <Head>
      <title>Dotabod | Chat features</title>
    </Head>

    <Header
      title='Chat features'
      subtitle='Choose which match events Dotabod announces in Twitch chat.'
    />

    <div id='new-features'>
      <ErrorBoundary>
        <NewFeatureChatToggles />
      </ErrorBoundary>
    </div>

    <div id='chatter'>
      <ErrorBoundary>
        <ChatterCard />
      </ErrorBoundary>
    </div>
  </>
)

FeaturesPage.getLayout = function getLayout(page: ReactElement) {
  return <DashboardShell>{page}</DashboardShell>
}

export const getServerSideProps = requireDashboardAccess()

export default FeaturesPage
