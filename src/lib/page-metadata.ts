import type { Metadata } from 'next'

interface PageSeo {
  title: string
  description: string
  canonicalUrl?: string
  ogType?: 'article' | 'profile' | 'website'
  noindex?: boolean
}

export const pageMetadata = ({
  title,
  description,
  canonicalUrl,
  ogType = 'website',
  noindex = false,
}: PageSeo): Metadata => ({
  alternates: canonicalUrl === undefined ? undefined : { canonical: canonicalUrl },
  description,
  openGraph: {
    description,
    images: ['https://dotabod.com/images/welcome.png'],
    title,
    type: ogType,
    url: canonicalUrl,
  },
  robots: noindex ? 'noindex' : undefined,
  title,
  twitter: { card: 'summary_large_image' },
})
