import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ProfileIdentity, ProfileSectionNav } from '@/components/profile-section-nav'

describe('profile navigation and compact streamer identity', () => {
  it('marks only Gift Pro current in the expanded profile navigation', () => {
    render(<ProfileSectionNav current='gift' username='Arteezy' />)

    const sections = within(screen.getByRole('navigation', { name: 'Profile sections' }))
    expect(sections.getAllByRole('link', { current: 'page' })).toHaveLength(1)
    expect(sections.getByRole('link', { current: 'page' })).toHaveAccessibleName('Gift Pro')
    expect(
      sections.getAllByRole('link').map((link) => ({
        href: link.getAttribute('href'),
        label: link.textContent?.trim(),
      })),
    ).toStrictEqual([
      { href: '/arteezy', label: 'Overview' },
      { href: '/arteezy/matches', label: 'Match history' },
      { href: '/arteezy/set', label: 'Cosmetic collection' },
      { href: '/arteezy/gift', label: 'Gift Pro' },
    ])
  })

  it('keeps profile section links on Dotabod for unsafe usernames', () => {
    render(<ProfileSectionNav current='overview' username='//attacker.example' />)

    const sections = within(screen.getByRole('navigation', { name: 'Profile sections' }))
    expect(sections.getAllByRole('link').map((link) => link.getAttribute('href'))).toStrictEqual([
      '/streamers',
      '/streamers',
      '/streamers',
      '/streamers',
    ])
  })

  it('renders compact streamer identity links and breadcrumb trails safely', () => {
    const { rerender } = render(
      <ProfileIdentity
        displayName='Arteezy'
        image='https://cdn.example/arteezy.png'
        username='arteezy'
      />,
    )

    expect(screen.getByRole('link', { name: 'Arteezy' })).toHaveAttribute('href', '/arteezy')
    expect(screen.getByRole('link', { name: 'Watch on Twitch' })).toHaveAttribute(
      'href',
      'https://twitch.tv/arteezy',
    )

    rerender(
      <ProfileIdentity
        displayName='Arteezy'
        image={null}
        showTwitchLink={false}
        trail={[{ href: '/arteezy/set', label: 'Collection' }, { label: 'Anti-Mage' }]}
        username='arteezy'
      />,
    )

    expect(screen.getByRole('link', { name: 'Collection' })).toHaveAttribute('href', '/arteezy/set')
    expect(screen.queryByRole('link', { name: 'Watch on Twitch' })).not.toBeInTheDocument()
  })

  it('falls back to the streamers directory when identity receives an unsafe username', () => {
    render(<ProfileIdentity displayName='Attacker' image={null} username='//attacker.example' />)

    expect(screen.getByRole('link', { name: 'Attacker' })).toHaveAttribute('href', '/streamers')
    expect(screen.queryByRole('link', { name: 'Watch on Twitch' })).not.toBeInTheDocument()
  })
})
