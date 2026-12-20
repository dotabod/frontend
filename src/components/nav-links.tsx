import { GiftIcon } from 'lucide-react'
import Link from 'next/link'

import { footerNavLinks, primaryNavLinks } from './navigation'

interface NavLinksProps {
  bottom?: boolean
}

export const NavLinks = ({ bottom = false }: NavLinksProps) => {
  const links = bottom ? footerNavLinks : primaryNavLinks

  return (
    <>
      {links.map(([label, href, tooltip]) => (
        <Link
          key={href}
          prefetch={false}
          href={href}
          target={href.startsWith('http') ? '_blank' : undefined}
          title={tooltip}
          className='-mx-3 -my-2 flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-gray-300! transition-colors hover:bg-white/8 hover:text-white! focus-visible:bg-white/8'
        >
          {label === 'Gift Pro' && <GiftIcon aria-hidden className='h-4 w-4' />}
          {label}
        </Link>
      ))}
    </>
  )
}
