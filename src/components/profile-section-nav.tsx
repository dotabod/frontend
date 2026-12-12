import Link from 'next/link'

import { Container } from '@/components/container'

const sections = [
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

interface ProfileSectionNavProps {
  current: (typeof sections)[number]['section']
  username: string
}

export const ProfileSectionNav = ({ current, username }: ProfileSectionNavProps) => {
  const login = username.trim().toLowerCase()
  const valid = /^[a-z0-9_]{1,25}$/u.test(login)
  return (
    <div className='border-y border-white/10 bg-gray-950 font-sans'>
      <Container>
        <nav
          aria-label='Profile sections'
          className='flex justify-between gap-3 overflow-x-auto overflow-y-hidden sm:justify-start sm:gap-8'
        >
          {sections.map((item) => (
            <Link
              key={item.section}
              href={valid ? `/${login}${item.path}` : '/streamers'}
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
