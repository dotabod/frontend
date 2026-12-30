'use client'

import BetsCard from '@/components/Dashboard/Features/bets-card'
import IdeaCard from '@/components/Dashboard/Features/idea-card'
import LanguageCard from '@/components/Dashboard/Features/language-card'
import MmrTrackerCard from '@/components/Dashboard/Features/mmr-tracker-card'
import NewFeaturesCard from '@/components/Dashboard/Features/new-features-card'
import { RankOnlyCard } from '@/components/Dashboard/Features/rank-only-card'
import StreamDelayCard from '@/components/Dashboard/Features/stream-delay'
import Header from '@/components/Dashboard/header'
import ErrorBoundary from '@/components/error-boundary'

const FeaturesPage = () => (
  <>
    <Header
      title='Overview'
      subtitle='Set your bot language, stream delay, predictions, and MMR tracking.'
    />

    <div className='grid grid-cols-1 gap-4 @4xl:grid-cols-2 [&>div]:min-w-0 [&>div>.dotabod-card]:h-full'>
      <div id='language'>
        <ErrorBoundary>
          <LanguageCard />
        </ErrorBoundary>
      </div>
      <div id='stream-delay'>
        <ErrorBoundary>
          <StreamDelayCard />
        </ErrorBoundary>
      </div>
      <div id='mmr-tracker'>
        <ErrorBoundary>
          <MmrTrackerCard />
        </ErrorBoundary>
      </div>
      <div id='bets'>
        <ErrorBoundary>
          <BetsCard />
        </ErrorBoundary>
      </div>
      <div id='rank-only'>
        <ErrorBoundary>
          <RankOnlyCard />
        </ErrorBoundary>
      </div>
      <div id='new-features'>
        <ErrorBoundary>
          <NewFeaturesCard />
        </ErrorBoundary>
      </div>
    </div>
    <IdeaCard />
  </>
)

export default FeaturesPage
