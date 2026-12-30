import { ArrowUpRight } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { Fragment } from 'react'
import type { SyntheticEvent } from 'react'

import { Container } from '@/components/container'
import { LinkPending } from '@/components/link-pending'
import { normalizeProfileLogin, PROFILE_SECTIONS } from '@/components/profile-sections'
import type { ProfileSection } from '@/components/profile-sections'

const DEFAULT_AVATAR = '/images/hero/default.png'

interface ProfileTrailItem {
  href?: string
  label: string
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
              className='relative shrink-0 border-b-2 border-transparent py-3 text-sm font-medium whitespace-nowrap text-gray-400! transition-colors first-letter:uppercase hover:border-gray-700 hover:text-gray-200! focus-visible:outline-2! focus-visible:-outline-offset-2 focus-visible:outline-purple-400 aria-[current=page]:border-purple-500 aria-[current=page]:text-purple-200!'
            >
              {item.label}
              <LinkPending className='inset-x-0 -bottom-0.5' />
            </Link>
          ))}
        </nav>
      </Container>
    </div>
  )
}

const showDefaultAvatar = ({ currentTarget }: SyntheticEvent<HTMLImageElement>) => {
  if (currentTarget.getAttribute('src') !== DEFAULT_AVATAR) {
    currentTarget.src = DEFAULT_AVATAR
  }
}

export const ProfileAvatar = ({
  image,
  alt = '',
  size,
  className,
  loading = 'lazy',
}: {
  image?: string | null
  alt?: string
  loading?: 'lazy' | 'eager'
  size: number
  className: string
}) => (
  <Image
    src={image === null || image === undefined || image === '' ? DEFAULT_AVATAR : image}
    alt={alt}
    aria-hidden={alt === '' ? true : undefined}
    width={size}
    height={size}
    unoptimized
    loading={loading}
    onError={showDefaultAvatar}
    className={className}
  />
)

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
  const login = normalizeProfileLogin(username)
  const profileHref = login === null ? '/streamers' : `/${login}`
  const hasTrail = trail !== undefined && trail.length > 0

  return (
    <div className='flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-sm text-gray-400'>
      <Link
        prefetch={false}
        href={profileHref}
        className='group relative inline-flex min-w-0 items-center gap-2.5 rounded-md font-medium text-gray-100! transition-colors hover:text-white! focus-visible:outline-2! focus-visible:outline-offset-2 focus-visible:outline-purple-400'
      >
        <ProfileAvatar
          image={image}
          size={28}
          className='size-7 shrink-0 rounded-full bg-gray-800 object-cover ring-1 ring-white/15 transition-colors group-hover:ring-purple-400/70'
        />
        <span className='truncate'>{displayName}</span>
        <LinkPending className='inset-x-0 -bottom-1' />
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
                className='relative rounded-sm text-gray-300! transition-colors hover:text-white! focus-visible:outline-2! focus-visible:outline-offset-2 focus-visible:outline-purple-400'
              >
                {item.label}
                <LinkPending className='inset-x-0 -bottom-1' />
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
