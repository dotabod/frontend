'use client'

import ChatterCard from '@/components/Dashboard/Features/chatter-card'
import NewFeatureChatToggles from '@/components/Dashboard/Features/new-feature-chat-toggles'
import Header from '@/components/Dashboard/header'
import ErrorBoundary from '@/components/error-boundary'

const ChatPage = () => (
  <>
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

export default ChatPage
