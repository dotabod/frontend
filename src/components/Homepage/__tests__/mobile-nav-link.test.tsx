import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { MobileNavLink } from '../mobile-nav-link'

describe(MobileNavLink, () => {
  it('closes the mobile menu when navigating to pricing on the same page', () => {
    render(
      <Popover>
        <PopoverButton>Menu</PopoverButton>
        <PopoverPanel>
          <MobileNavLink href='/#pricing'>Pricing</MobileNavLink>
        </PopoverPanel>
      </Popover>,
    )

    const menu = screen.getByRole('button', { name: 'Menu' })
    fireEvent.click(menu)
    const link = screen.getByRole('link', { name: 'Pricing' })
    expect(link).toHaveAttribute('href', '/#pricing')
    fireEvent.click(link)
    expect(menu).toHaveAttribute('aria-expanded', 'false')
  })
})
