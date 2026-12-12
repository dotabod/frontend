import { CloseButton } from '@headlessui/react'
import Link from 'next/link'
import type { ComponentProps } from 'react'

type MobileNavLinkProps = Pick<ComponentProps<typeof Link>, 'children' | 'href' | 'prefetch'>

export const MobileNavLink = ({ children, ...props }: MobileNavLinkProps) => (
  <CloseButton
    as={Link}
    className='block py-1 text-base leading-7 font-medium text-gray-200! hover:text-white!'
    {...props}
  >
    {children}
  </CloseButton>
)
