'use client'

import { Faqs } from '@/components/Homepage/faqs'
import { Hero } from '@/components/Homepage/hero'
import { PrimaryFeatures } from '@/components/Homepage/primary-features'
import { SecondaryFeatures } from '@/components/Homepage/secondary-features'
import { Pricing } from '@/components/pricing'

const HomePage = () => (
  <>
    <Hero />
    <PrimaryFeatures />
    <SecondaryFeatures />
    <Pricing />
    <Faqs />
  </>
)

export default HomePage
