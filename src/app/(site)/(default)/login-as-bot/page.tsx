import { pageMetadata } from '@/lib/page-metadata'

import LoginAsBotPage from './login-as-bot-page'

export const metadata = pageMetadata({
  description:
    'Sign in to your Dotabod chat bot account to access your dashboard and manage your Dota 2 streaming tools.',
  noindex: true,
  title: 'Sign In (chat bot) | Dotabod',
})

const Page = () => <LoginAsBotPage />

export default Page
