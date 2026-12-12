import Head from 'next/head'
import type { ReactElement } from 'react'

import DashboardShell from '@/components/Dashboard/dashboard-shell'
import { TierSwitch } from '@/components/Dashboard/Features/tier-switch'
import WhatsNewFeed from '@/components/Dashboard/Features/whats-new-feed'
import Header from '@/components/Dashboard/header'
import { Settings } from '@/lib/default-settings'
import { useUpdateSetting } from '@/lib/hooks/use-update-setting'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'
import { whatsNewSorted } from '@/lib/whats-new'
import type { NextPageWithLayout } from '@/pages/_app'

const WhatsNewPage: NextPageWithLayout = () => {
  const { data: master } = useUpdateSetting(Settings.autoOptInNewFeatures)

  return (
    <>
      <Head>
        <title>Dotabod | What&apos;s new</title>
      </Head>
      <Header title="What's new" />

      <section
        aria-labelledby='new-feature-defaults'
        className='rounded-lg border border-white/10 bg-gray-900 p-5 @3xl:flex @3xl:items-center @3xl:justify-between @3xl:gap-8'
      >
        <div className='max-w-2xl'>
          <h2 id='new-feature-defaults' className='m-0! text-base font-semibold text-gray-100'>
            New feature defaults
          </h2>
          <p className='mt-1 mb-0! text-sm leading-6 text-gray-400'>
            Individual feature switches override this default.
          </p>
        </div>
        <TierSwitch
          className='mt-4 shrink-0 @3xl:mt-0'
          settingKey={Settings.autoOptInNewFeatures}
          label='Turn on new features automatically'
        />
      </section>

      <WhatsNewFeed entries={whatsNewSorted} master={master} />
    </>
  )
}

WhatsNewPage.getLayout = function getLayout(page: ReactElement) {
  return (
    <DashboardShell
      seo={{
        canonicalUrl: 'https://dotabod.com/dashboard/whats-new',
        description: 'Recent Dotabod releases, examples, and optional feature controls.',
        noindex: true,
        title: "What's New | Dotabod",
      }}
    >
      {page}
    </DashboardShell>
  )
}

export const getServerSideProps = requireDashboardAccess()

export default WhatsNewPage
