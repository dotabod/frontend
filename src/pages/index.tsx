import type { ReactElement } from 'react'

import { Faqs } from '@/components/Homepage/faqs'
import { Hero } from '@/components/Homepage/hero'
import HomepageShell from '@/components/Homepage/homepage-shell'
import { PrimaryFeatures } from '@/components/Homepage/primary-features'
import { SecondaryFeatures } from '@/components/Homepage/secondary-features'
import { Pricing } from '@/components/pricing'
import type { NextPageWithLayout } from '@/pages/_app'

const Index: NextPageWithLayout = () => (
  <>
    <Hero />
    <PrimaryFeatures />
    <SecondaryFeatures />
    <Pricing />
    <Faqs />
  </>
)

Index.getLayout = function getLayout(page: ReactElement) {
  return (
    <HomepageShell
      seo={{
        canonicalUrl: 'https://dotabod.com/',
        description:
          'Automate Twitch predictions, show live MMR and match stats in OBS, and give viewers Dota 2 chat commands with Dotabod.',
        title: 'Dotabod | Dota 2 Twitch Bot and OBS Overlays',
      }}
    >
      {page}
    </HomepageShell>
  )
}

export default Index
