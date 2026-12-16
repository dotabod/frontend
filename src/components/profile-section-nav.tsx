import { ArrowUpRight } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { Fragment, useState } from 'react'

import { Container } from '@/components/container'

const DEFAULT_AVATAR = '/images/hero/default.png'
const TWITCH_LOGIN_PATTERN = /^[a-z0-9_]{1,25}$/u

const PROFILE_SECTIONS = [
  { label: 'Overview', path: '', section: 'overview' },
  { label: 'Match history', path: '/matches', section: 'matches' },
  {
    label: (
      <>
        <span className='sr-only sm:not-sr-only'>Cosmetic </span>collection
      </>
    ),
    path: '/set',
    section: 'collection',
  },
  { label: 'Gift Pro', path: '/gift', section: 'gift' },
] as const

type ProfileSection = (typeof PROFILE_SECTIONS)[number]['section']

interface ProfileTrailItem {
  href?: string
  label: string
}

const normalizeProfileLogin = (username: string | undefined): string | null => {
  if (username === undefined) {
    return null
  }
  const login = username.trim().toLowerCase()
  return TWITCH_LOGIN_PATTERN.test(login) ? login : null
}

interface ProfileSectionNavProps {
  current: ProfileSection
  username: string
}

export const ProfileSectionNav = ({ current, username }: ProfileSectionNavProps) => {
  const login = normalizeProfileLogin(username)

  return (
    <div className='border-y border-white/10 bg-[#0a0d16] font-sans'>
      <Container>
        <nav
          aria-label='Profile sections'
          className='flex justify-between gap-3 overflow-x-auto overflow-y-hidden sm:justify-start sm:gap-8'
        >
          {PROFILE_SECTIONS.map((item) => (
            <Link
              prefetch={false}
              key={item.section}
              href={login === null ? '/streamers' : `/${login}${item.path}`}
              aria-current={item.section === current ? 'page' : undefined}
              className='shrink-0 border-b-2 border-transparent py-3 text-sm font-medium whitespace-nowrap text-gray-400! transition-colors first-letter:uppercase hover:border-gray-700 hover:text-gray-200! focus-visible:outline-2! focus-visible:-outline-offset-2 focus-visible:outline-purple-400 aria-[current=page]:border-purple-500 aria-[current=page]:text-purple-200!'
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </Container>
    </div>
  )
}

interface ProfileIdentityProps {
  displayName: string
  image?: string | null
  showTwitchLink?: boolean
  trail?: ProfileTrailItem[]
  username: string
}

export const ProfileIdentity = ({
  displayName,
  image,
  showTwitchLink = true,
  trail,
  username,
}: ProfileIdentityProps) => {
  const [failedImage, setFailedImage] = useState<string | null>(null)
  const login = normalizeProfileLogin(username)
  const profileHref = login === null ? '/streamers' : `/${login}`
  const hasImage = image !== null && image !== undefined && image !== '' && failedImage !== image
  const avatarSrc = hasImage ? image : DEFAULT_AVATAR
  const hasTrail = trail !== undefined && trail.length > 0

  return (
    <div className='flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-sm text-gray-400'>
      <Link
        prefetch={false}
        href={profileHref}
        className='group inline-flex min-w-0 items-center gap-2.5 rounded-md font-medium text-gray-100! transition-colors hover:text-white! focus-visible:outline-2! focus-visible:outline-offset-2 focus-visible:outline-purple-400'
      >
        <Image
          src={avatarSrc}
          alt=''
          aria-hidden
          width={28}
          height={28}
          unoptimized
          onError={() => {
            if (image !== null && image !== undefined && image !== '') {
              setFailedImage(image)
            }
          }}
          className='size-7 shrink-0 rounded-full bg-gray-800 object-cover ring-1 ring-white/15 transition-colors group-hover:ring-purple-400/70'
        />
        <span className='truncate'>{displayName}</span>
      </Link>

      {hasTrail &&
        trail.map((item) => (
          <Fragment key={item.label}>
            <span aria-hidden className='text-gray-500'>
              /
            </span>
            {item.href === undefined ? (
              <span className='text-gray-300'>{item.label}</span>
            ) : (
              <Link
                prefetch={false}
                href={item.href}
                className='rounded-sm text-gray-300! transition-colors hover:text-white! focus-visible:outline-2! focus-visible:outline-offset-2 focus-visible:outline-purple-400'
              >
                {item.label}
              </Link>
            )}
          </Fragment>
        ))}

      {showTwitchLink && !hasTrail && login !== null && (
        <>
          <span aria-hidden className='text-gray-500'>
            ·
          </span>
          <a
            href={`https://twitch.tv/${login}`}
            target='_blank'
            rel='noopener noreferrer'
            className='inline-flex items-center gap-0.5 rounded-sm font-medium text-purple-300! transition-colors hover:text-purple-200! focus-visible:outline-2! focus-visible:outline-offset-2 focus-visible:outline-purple-400'
          >
            Watch on Twitch
            <ArrowUpRight size={14} aria-hidden />
          </a>
        </>
      )}
    </div>
  )
}
