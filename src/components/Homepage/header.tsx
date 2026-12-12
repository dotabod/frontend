import { Popover, PopoverButton } from '@headlessui/react'
import { AnimatePresence, motion } from 'framer-motion'
import { GiftIcon } from 'lucide-react'
import Link from 'next/link'
import type { FC } from 'react'
import { Container } from 'src/components/container'
import { Logo } from 'src/components/logo'
import { NavLinks, primaryNavLinks } from 'src/components/nav-links'

import { ChevronUpIcon } from '../chevron-up-icon'
import { LoginButton } from './login-button'
import { MenuIcon } from './menu-icon'
import { MobileNavLink } from './mobile-nav-link'

export const Header: FC = () => (
  <header className='bg-gray-800 has-[~main_#homepage-hero]:bg-[#0d101a]'>
    <nav>
      <Container className='relative z-50 flex justify-between py-8'>
        <div className='relative z-10 flex items-center gap-16'>
          <Link href='/' aria-label='Home'>
            <Logo className='h-10 w-auto' />
          </Link>
          <div className='hidden lg:flex lg:gap-10'>
            <NavLinks />
          </div>
        </div>
        <div className='flex items-center gap-6'>
          <Popover className='lg:hidden'>
            {({ open }) => (
              <>
                <PopoverButton
                  className='relative z-10 -m-2 inline-flex items-center rounded-lg stroke-slate-300 p-2 hover:bg-gray-200/50 hover:stroke-gray-600 not-focus-visible:focus:outline-hidden active:stroke-gray-900'
                  aria-label='Toggle site navigation'
                >
                  {({ open }) =>
                    open ? <ChevronUpIcon className='h-6 w-6' /> : <MenuIcon className='h-6 w-6' />
                  }
                </PopoverButton>
                <AnimatePresence initial={false}>
                  {open && (
                    <>
                      <Popover.Overlay
                        static
                        as={motion.div}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className='fixed inset-0 z-0 bg-gray-300/60 backdrop-blur-sm'
                      />
                      <Popover.Panel
                        static
                        as={motion.div}
                        initial={{ opacity: 0, y: -32 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{
                          opacity: 0,
                          transition: { duration: 0.2 },
                          y: -32,
                        }}
                        className='absolute inset-x-0 top-0 z-0 max-h-dvh origin-top overflow-y-auto rounded-b-2xl bg-gray-800 px-6 pt-32 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl shadow-gray-900/20'
                      >
                        {/* Derived from the same primaryNavLinks the desktop nav uses
                            so the two never drift. Legal + GitHub/Discord live in the footer. */}
                        <div className='space-y-4'>
                          {primaryNavLinks.map(([label, href]) => (
                            <MobileNavLink key={href} href={href}>
                              {label === 'Gift Pro' ? (
                                <span className='flex items-center gap-2'>
                                  <GiftIcon className='h-4 w-4' />
                                  {label}
                                </span>
                              ) : (
                                label
                              )}
                            </MobileNavLink>
                          ))}
                          <MobileNavLink href='/dashboard' prefetch={false}>
                            Dashboard
                          </MobileNavLink>
                        </div>
                        <div className='mt-8 flex flex-col gap-4'>
                          <LoginButton />
                        </div>
                      </Popover.Panel>
                    </>
                  )}
                </AnimatePresence>
              </>
            )}
          </Popover>
          <LoginButton className='hidden! lg:flex!' />
        </div>
      </Container>
    </nav>
  </header>
)
