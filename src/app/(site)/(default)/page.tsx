import { pageMetadata } from '@/lib/page-metadata'

import HomePage from './home-page'

export const metadata = pageMetadata({
  canonicalUrl: 'https://dotabod.com/',
  description:
    'Automate Twitch predictions, show live MMR and match stats in OBS, and give viewers Dota 2 chat commands with Dotabod.',
  title: 'Dotabod | Dota 2 Twitch Bot and OBS Overlays',
})

const Page = () => <HomePage />

export default Page
