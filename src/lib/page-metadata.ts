import type { Metadata } from 'next'

interface PageSeo {
  title: string
  description: string
  canonicalUrl?: string
  ogType?: 'article' | 'profile' | 'website'
  noindex?: boolean
  image?: { url: string; alt: string; width?: number; height?: number }
  /** `summary` shows a small square image beside the text. */
  twitterCard?: 'summary' | 'summary_large_image'
}

// The hosts in next.config.mjs images.remotePatterns. A test keeps the two the same.
export const IMAGE_HOSTS = [
  'avatars.steamstatic.com',
  'static-cdn.jtvnw.net',
  'i.imgur.com',
  'cdn.7tv.app',
  'lastfm.freetls.fastly.net',
  'cdn.frankerfacez.com',
  'cdn.betterttv.net',
  'avatars.akamai.steamstatic.com',
  'avatars.cloudflare.steamstatic.com',
]

/** Shares a page with the streamer's avatar, or returns nothing, which keeps the default image. */
export const avatarShare = (
  avatar: string | null | undefined,
  name: string,
): Pick<PageSeo, 'image' | 'twitterCard'> => {
  const source = avatar ?? ''
  if (!URL.canParse(source)) {
    return {}
  }
  const { hostname, href, protocol } = new URL(source)
  if (protocol !== 'https:' || !IMAGE_HOSTS.includes(hostname)) {
    return {}
  }
  return { image: { alt: `${name}’s avatar`, url: href }, twitterCard: 'summary' }
}

export const pageMetadata = ({
  title,
  description,
  canonicalUrl,
  ogType = 'website',
  noindex = false,
  image,
  twitterCard = 'summary_large_image',
}: PageSeo): Metadata => ({
  alternates: canonicalUrl === undefined ? undefined : { canonical: canonicalUrl },
  description,
  openGraph: {
    description,
    images: [image ?? 'https://dotabod.com/images/welcome.png'],
    title,
    type: ogType,
    url: canonicalUrl,
  },
  robots: noindex ? 'noindex' : undefined,
  title,
  twitter: { card: twitterCard },
})
