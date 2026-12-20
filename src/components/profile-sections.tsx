const TWITCH_LOGIN_PATTERN = /^[a-z0-9_]{1,25}$/u

export const PROFILE_SECTIONS = [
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

export type ProfileSection = (typeof PROFILE_SECTIONS)[number]['section']

export const normalizeProfileLogin = (username: string | string[] | undefined): string | null => {
  if (username === undefined || Array.isArray(username)) {
    return null
  }
  const login = username.trim().toLowerCase()
  return TWITCH_LOGIN_PATTERN.test(login) ? login : null
}
