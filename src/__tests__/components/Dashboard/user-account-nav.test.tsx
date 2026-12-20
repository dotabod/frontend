import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { UserAccountNav } from '@/components/user-account-nav'

import { renderDashboard } from './render-dashboard'

const avatarImage = () => screen.getByRole('img', { name: 'User Avatar' })

describe('UserAccountNav avatar dropdown', () => {
  it('lets the avatar load immediately and falls back if the image fails', () => {
    renderDashboard(<UserAccountNav />)
    const avatar = avatarImage()
    expect(avatar.closest('.hidden')).toBeNull()
    expect(avatar.getAttribute('src')).toContain('avatar.png')
    fireEvent.error(avatar)
    expect(avatar.getAttribute('src')).toContain('default.png')
    fireEvent.error(avatar)
    expect(avatar.getAttribute('src')).toContain('default.png')
  })

  it.each([
    { isImpersonating: false, role: 'admin' },
    { isImpersonating: false, role: 'user' },
    { isImpersonating: true, role: 'admin' },
    { isImpersonating: true, role: 'user' },
  ] as const)(
    'shows the right account actions for $role with impersonation $isImpersonating',
    async ({ role, isImpersonating }) => {
      renderDashboard(<UserAccountNav />, { isImpersonating, role })
      fireEvent.mouseOver(avatarImage())
      const dashboard = await screen.findByText('Dashboard')
      expect(dashboard).toBeInTheDocument()
      expect(screen.getByText('Gift Pro')).toBeInTheDocument()
      expect(screen.getByText('Logout')).toBeInTheDocument()
      expect(Boolean(screen.queryByText('Billing'))).toBe(!isImpersonating)
      expect(Boolean(screen.queryByText('Your data'))).toBe(!isImpersonating)
    },
  )
})
