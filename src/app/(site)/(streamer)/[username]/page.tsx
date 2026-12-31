import type { Metadata } from 'next'

import { serializeJsonLd } from '@/lib/json-ld'
import type { ProfileJsonLd } from '@/lib/json-ld'
import { avatarShare, pageMetadata } from '@/lib/page-metadata'

import { loadProfile } from './load-profile'
import ProfilePage from './profile-page'

export const dynamic = 'force-dynamic'

interface ProfileRouteProps {
  params: Promise<{ username: string }>
}

// Route parameters arrive percent-encoded, so /[username] reaches this as %5Busername%5D.
const load = async ({ params }: ProfileRouteProps) => {
  const { username } = await params
  return await loadProfile(decodeURIComponent(username))
}

export const generateMetadata = async (props: ProfileRouteProps): Promise<Metadata> => {
  const { userData } = await load(props)
  const name = userData.displayName ?? userData.name
  return pageMetadata({
    canonicalUrl: `https://dotabod.com/${userData.name}`,
    description: `Find Twitch chat commands for ${name}, browse recent Dota 2 matches, and see hero win rates and equipped cosmetics.`,
    ...avatarShare(userData.image, name),
    ogType: 'profile',
    title: `${name}’s Dota 2 commands and stats | Dotabod`,
  })
}

const ProfileRoute = async (props: ProfileRouteProps) => {
  const profile = await load(props)
  const { userData } = profile
  const jsonLd: ProfileJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    mainEntity: {
      '@type': 'Person',
      name: userData.displayName ?? userData.name,
      url: `https://twitch.tv/${userData.name}`,
    },
    url: `https://dotabod.com/${userData.name}`,
  }
  if (userData.image !== null && userData.image !== '') {
    jsonLd.mainEntity.image = userData.image
  }

  return (
    <>
      <script type='application/ld+json'>{serializeJsonLd(jsonLd)}</script>
      <ProfilePage {...profile} />
    </>
  )
}

export default ProfileRoute
