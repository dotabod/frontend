import Head from 'next/head'
import type { ReactNode } from 'react'

import Banner from '@/components/banner'
import CookieConsent from '@/components/cookie-consent'
import { Footer } from '@/components/Homepage/footer'
import { Header } from '@/components/Homepage/header'
import { SitePalette } from '@/components/site-palette'
import useMaybeSignout from '@/lib/hooks/use-maybe-signout'

import HubSpot from '../hub-spot'

interface SEOProps {
  title: string
  description: string
  canonicalUrl?: string
  ogType?: string
  noindex?: boolean
}

const HomepageShell = ({
  streamerPage,
  children,
  seo,
}: {
  streamerPage?: boolean
  children?: ReactNode
  seo: SEOProps
}) => {
  useMaybeSignout()

  const { title, description, canonicalUrl, ogType = 'website', noindex = false } = seo

  return (
    <>
      <Head>
        <title>{title}</title>
        <link
          rel='preload'
          href='/fonts/Inter-roman-latin.76e69d28.woff2'
          as='font'
          type='font/woff2'
          crossOrigin='anonymous'
        />
        <meta name='description' content={description} />
        {noindex && <meta name='robots' content='noindex' />}
        {canonicalUrl !== undefined && <link rel='canonical' href={canonicalUrl} />}
        <meta property='og:type' content={ogType} />
        {canonicalUrl !== undefined && <meta property='og:url' content={canonicalUrl} />}
        <meta property='og:title' content={title} />
        <meta property='og:description' content={description} />
        <meta property='og:image' content='https://dotabod.com/images/welcome.png' />
        <meta name='twitter:card' content='summary_large_image' />
        <style global jsx>{`
          html,
          #__next,
          body {
            background-color: ${streamerPage === true ? '#0d101a' : '#1f2937'};
          }
        `}</style>
      </Head>

      <SitePalette />
      <Banner />
      <Header />
      <HubSpot />
      <main
        data-streamer-page={streamerPage}
        className='bg-gray-800 has-[#homepage-hero]:bg-gray-950 data-[streamer-page=true]:bg-[#0d101a] data-[streamer-page=true]:font-sans data-[streamer-page=true]:text-gray-200'
        style={{
          minHeight: 'calc(100dvh - 379px)',
        }}
      >
        {children}
      </main>
      <Footer />
      <CookieConsent />
    </>
  )
}

export default HomepageShell
