import { Tooltip } from 'antd'
import { GiftIcon } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import type { ReactElement } from 'react'

import HomepageShell from '@/components/Homepage/homepage-shell'
import type { NextPageWithLayout } from '@/pages/_app'

type NavLinkItem = [string, string, string?]

const mainNavLinks: NavLinkItem[] = [
  ['Features', '/#features'],
  ['Pricing', '/#pricing'],
  ['FAQs', '/#faqs'],
  ['Blog', '/blog'],
  ['Gift Pro', '/gift', 'Gift Dotabod Pro to your favorite streamer'],
  ['Contact Us', '/contact'],
]

// Additional helpful links
const additionalLinks: NavLinkItem[] = [
  ['Home', '/'],
  ['Privacy Policy', '/privacy-policy'],
  ['Terms of Service', '/terms-of-service'],
  ['Cookie Policy', '/cookies'],
  ['Discord', 'https://discord.dotabod.com'],
]

const NavLink = ({
  link: [label, href, tooltip],
  main = false,
}: {
  link: NavLinkItem
  main?: boolean
}) => {
  const external = href.startsWith('http')
  const anchor = (
    <a
      href={href}
      target={external ? '_blank' : undefined}
      rel={external ? 'noopener noreferrer' : undefined}
      className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors motion-reduce:transition-none ${
        main
          ? 'text-gray-300 delay-150 hover:bg-gray-700 hover:text-white hover:delay-0 focus-visible:bg-gray-700 focus-visible:text-white focus-visible:delay-0'
          : 'text-purple-400 hover:text-purple-300 focus-visible:text-purple-300'
      }`}
    >
      {label === 'Gift Pro' && <GiftIcon aria-hidden className='h-4 w-4' />}
      {label}
    </a>
  )
  if (tooltip === undefined) {
    return anchor
  }
  return (
    <Tooltip title={tooltip} placement='top'>
      {anchor}
    </Tooltip>
  )
}

const NotFound: NextPageWithLayout = () => (
  <div
    className='grid grid-cols-1 grid-rows-[1fr_auto_1fr] bg-gray-900 text-gray-100 lg:grid-cols-[max(50%,36rem)_1fr]'
    style={{
      minHeight: 'inherit',
    }}
  >
    <div className='mx-auto w-full max-w-7xl px-6 py-24 sm:py-32 lg:col-span-2 lg:col-start-1 lg:row-start-2 lg:px-8'>
      <div className='max-w-lg'>
        <div className='text-purple-400'>
          <span className='text-7xl font-bold'>404</span>
        </div>
        <h1 className='mt-4 text-3xl font-bold tracking-tight text-white sm:text-5xl'>
          Page not found
        </h1>
        <p className='mt-6 text-base leading-7 text-gray-300'>
          The page you&apos;re looking for doesn&apos;t exist or has been moved.
        </p>

        {/* Main navigation links */}
        <div className='mt-8'>
          <h2 className='mb-3 text-sm font-semibold text-gray-300'>Main navigation:</h2>
          <div className='flex flex-wrap gap-1'>
            {mainNavLinks.map((link) => (
              <NavLink key={link[1]} link={link} main />
            ))}
          </div>
        </div>

        {/* Additional helpful links */}
        <div className='mt-8'>
          <h2 className='mb-3 text-sm font-semibold text-gray-300'>Additional links:</h2>
          <div className='grid grid-cols-2 gap-x-4 gap-y-1'>
            {additionalLinks.map((link) => (
              <NavLink key={link[1]} link={link} />
            ))}
          </div>
        </div>

        <div className='mt-10'>
          <Link
            href='/'
            prefetch={false}
            className='inline-flex items-center rounded-md bg-purple-600 px-3.5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-purple-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-600'
          >
            <span aria-hidden='true'>&larr;</span>
            <span className='ms-1'>Back to home</span>
          </Link>
        </div>
      </div>
    </div>
    <div className='hidden lg:relative lg:col-start-2 lg:row-start-1 lg:row-end-4 lg:block'>
      <div className='absolute inset-0 z-10 bg-gradient-to-r from-gray-900 to-transparent rtl:bg-gradient-to-l' />
      <Image
        fill
        sizes='(min-width: 1024px) 50vw, 0px'
        src='/images/404.webp'
        alt='Lost in space illustration'
        className='absolute inset-0 h-full w-full rounded-sm object-cover opacity-80'
      />
    </div>
  </div>
)

NotFound.getLayout = function getLayout(page: ReactElement) {
  return (
    <HomepageShell
      seo={{
        description: 'The page you are looking for could not be found.',
        noindex: true,
        title: 'Page Not Found | Dotabod',
      }}
    >
      {page}
    </HomepageShell>
  )
}

export default NotFound
