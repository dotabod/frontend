'use client'

import type { ReactNode } from 'react'

import Banner from '@/components/banner'
import CookieConsent from '@/components/cookie-consent'
import { Footer } from '@/components/Homepage/footer'
import { Header } from '@/components/Homepage/header'
import { SitePalette } from '@/components/site-palette'
import useMaybeSignout from '@/lib/hooks/use-maybe-signout'

import HubSpot from '../hub-spot'

const HomepageShell = ({
  streamerPage,
  children,
}: {
  streamerPage?: boolean
  children?: ReactNode
}) => {
  useMaybeSignout()

  return (
    <>
      <link
        rel='preload'
        href='/fonts/Inter-roman-latin.76e69d28.woff2'
        as='font'
        type='font/woff2'
        crossOrigin='anonymous'
      />
      <style>{`html, body, #root { background-color: ${streamerPage === true ? '#0d101a' : '#1f2937'}; }`}</style>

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
